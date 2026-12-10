import type { Server } from "node:http";

import { requestPayloadLimit, Response, type Push, type Snapshot } from "@chef/protocol";
import { Schema } from "effect";
import { WebSocketServer, type WebSocket } from "ws";

import { type MissionOwners, visibleSnapshot } from "../missions/owners";
import { localAccess, pushAllowed, type ConnectionAccess } from "../remote/access";

const slowClientBacklog = 8 * 1024 * 1024;

const snapshotFor = (snapshot: Snapshot, connection: ConnectionAccess | undefined) =>
  connection?.user ? visibleSnapshot(snapshot, connection.user.id) : snapshot;

export function openConnections(server: Server, owners: Pick<MissionOwners, "ownedBy">) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: requestPayloadLimit });
  const access = new WeakMap<WebSocket, ConnectionAccess>();

  server.on("upgrade", (request, socket, head) => {
    sockets.handleUpgrade(request, socket, head, (client) => {
      access.set(client, localAccess());

      sockets.emit("connection", client, request);
    });
  });

  const tcpClients = (matches: (connection: ConnectionAccess) => boolean) =>
    [...sockets.clients].filter((client) => {
      const connection = access.get(client);

      return connection?.transport === "tcp" && matches(connection);
    });

  const snapshotDelivery = new WeakMap<
    WebSocket,
    {
      sending: boolean;
      revision: number;
      pending: { revision: number; message: string } | undefined;
    }
  >();

  const snapshotDeliveryOf = (client: WebSocket) => {
    const known = snapshotDelivery.get(client);

    if (known) return known;
    const created = { sending: false, revision: 0, pending: undefined };

    snapshotDelivery.set(client, created);

    return created;
  };

  // SAFETY: only the newest snapshot matters, so a client that reads slowly keeps one snapshot in flight and the latest one waiting instead of a queue that outgrows the buffer limit and disconnects it. A waiting snapshot older than what the client already received is dropped.
  const sendSnapshot = (client: WebSocket, revision: number, message: string) => {
    const delivery = snapshotDeliveryOf(client);

    if (revision < delivery.revision) return;

    if (delivery.sending) {
      delivery.pending = { revision, message };

      return;
    }

    delivery.sending = true;
    delivery.revision = revision;
    client.send(message, () => {
      const pending = delivery.pending;

      delivery.sending = false;
      delivery.pending = undefined;

      if (pending && client.readyState === client.OPEN)
        sendSnapshot(client, pending.revision, pending.message);
    });
  };

  const pushBacklog = new WeakMap<WebSocket, number>();

  // SAFETY: only unread pushes count, not replies the client asked for (one attachment can exceed the limit). The local desktop is never dropped; a remote client that stops reading is.
  const sendPush = (client: WebSocket, connection: ConnectionAccess, message: string) => {
    const backlog = pushBacklog.get(client) ?? 0;

    if (connection.transport === "tcp" && backlog > slowClientBacklog) {
      client.terminate();

      return;
    }

    const size = Buffer.byteLength(message);

    pushBacklog.set(client, backlog + size);
    client.send(message, () => pushBacklog.set(client, (pushBacklog.get(client) ?? size) - size));
  };

  const encode = (response: Response) => JSON.stringify(Schema.encodeSync(Response)(response));

  const broadcast = (push: Push, missionId?: string) => {
    const message = encode(push);
    const userSnapshots = new Map<string, string>();
    const concernsMission = push.type === "thread-event" || push.type === "terminal-event";

    for (const client of sockets.clients) {
      const connection = access.get(client);

      if (client.readyState !== client.OPEN) continue;
      if (!connection || !pushAllowed(connection, push)) continue;

      const user = connection.user;

      if (
        user &&
        (concernsMission || missionId !== undefined) &&
        (missionId === undefined || !owners.ownedBy(missionId, user.id))
      )
        continue;

      if (push.type !== "snapshot-changed") {
        sendPush(client, connection, message);

        continue;
      }

      const visible =
        user === null
          ? message
          : (userSnapshots.get(user.id) ??
            encode({ ...push, snapshot: visibleSnapshot(push.snapshot, user.id) }));

      if (user) userSnapshots.set(user.id, visible);
      sendSnapshot(client, push.snapshot.revision, visible);
    }
  };

  const sender = (socket: WebSocket) => (response: Response) => {
    if (socket.readyState !== socket.OPEN) return;

    if (
      response.type === "snapshot" ||
      response.type === "project-created" ||
      response.type === "draft-created" ||
      response.type === "mission-started"
    ) {
      const delivery = snapshotDeliveryOf(socket);

      delivery.revision = Math.max(delivery.revision, response.snapshot.revision);
      socket.send(
        encode({ ...response, snapshot: snapshotFor(response.snapshot, access.get(socket)) }),
      );

      return;
    }

    socket.send(encode(response));
  };

  return { sockets, access, tcpClients, broadcast, sender };
}

export type Connections = ReturnType<typeof openConnections>;
