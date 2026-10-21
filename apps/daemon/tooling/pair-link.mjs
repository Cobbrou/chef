import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import WebSocket from "ws";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    offer: { type: "boolean", default: false },
    scopes: { type: "string", default: "read,operate" },
    name: { type: "string" },
    ttl: { type: "string" },
  },
});

if (values.offer) {
  const dataDir = resolve(process.env.CHEF_DATA_DIR ?? join(homedir(), ".chef"));
  const socket = new WebSocket("ws://localhost/", {
    createConnection: () => createConnection(join(dataDir, "daemon.sock")),
  });

  const command = {
    type: "start-pairing",
    scopes: values.scopes.split(",").map((scope) => scope.trim()),
  };

  if (values.name) command.deviceName = values.name;
  if (values.ttl) command.ttlSeconds = Number(values.ttl);
  if (positionals[0]) command.url = positionals[0];

  socket.on("open", () => socket.send(JSON.stringify({ id: "pair-link", command })));

  socket.on("message", (data) => {
    const reply = JSON.parse(String(data));

    if (reply.id !== "pair-link") return;
    socket.close();

    if (reply.type !== "pairing-started") {
      console.error(reply.message ?? "The daemon refused the pairing.");
      process.exitCode = 1;

      return;
    }

    console.log(reply.link);
    console.error(`One-time link, valid until ${reply.offer.expiresAt}. Code: ${reply.shortCode}`);
  });

  socket.on("error", (error) => {
    console.error(`Couldn't reach the daemon in ${dataDir}: ${error.message}`);
    process.exitCode = 1;
  });
} else {
  const address = process.env.CHEF_DAEMON_TCP?.trim();
  const token = process.env.CHEF_DAEMON_TOKEN ?? "";
  const publicUrl = positionals[0];

  if (!address || token.length < 32) {
    console.error(
      "Set CHEF_DAEMON_TCP and CHEF_DAEMON_TOKEN (32+ characters) like the daemon does, or pass --offer.",
    );

    process.exit(1);
  }

  const url = publicUrl ?? `http://${address.startsWith(":") ? `127.0.0.1${address}` : address}`;

  console.log(`chef://pair?env=${encodeURIComponent(url)}#${encodeURIComponent(token)}`);
}
