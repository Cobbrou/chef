import type { Response } from "@chef/protocol";
import { Effect, Match } from "effect";
import { log } from "evlog";

import { attempt } from "../../shared/errors";
import { commandsOf, sent, type CommandOf, type Handler } from "../exchange";

const types = [
  "sign-up",
  "sign-in",
  "sign-out",
  "list-users",
  "list-user-invites",
  "invite-user",
  "revoke-user-invite",
  "set-user-role",
  "remove-user",
  "setup-code",
] as const;

export const isUserCommand = commandsOf(types);

export const userCommand: Handler<CommandOf<(typeof types)[number]>> = (
  { store, remote },
  { id, connection, send },
  command,
) =>
  Effect.gen(function* () {
    const { users } = remote;
    const machineOf = async () => {
      const machine = await store.machine();

      return { environmentId: machine.id, machine };
    };

    if (command.type === "sign-out") {
      yield* attempt(() => users.signOut(connection, () => send({ id, type: "ack" })));
      log.info({ action: "Chef user signed out", deviceId: connection.deviceId });

      return sent;
    }

    if (command.type === "set-user-role") {
      const { userId, role } = command;
      yield* attempt(() =>
        users.setRole(userId, role, async () =>
          send({ id, type: "users", users: await users.users() }),
        ),
      );

      log.info({ action: "Chef user role changed", userId, role });

      return sent;
    }

    const reply = yield* attempt(() =>
      Match.value(command).pipe(
        Match.withReturnType<Promise<Response>>(),
        Match.when({ type: "sign-up" }, async (input): Promise<Response> => ({
          id,
          type: "signed-in",
          ...(await users.signUp(input, connection)),
          ...(await machineOf()),
        })),
        Match.when({ type: "sign-in" }, async (input): Promise<Response> => ({
          id,
          type: "signed-in",
          ...(await users.signIn(input, connection)),
          ...(await machineOf()),
        })),
        Match.when({ type: "list-users" }, async (): Promise<Response> => ({
          id,
          type: "users",
          users: await users.users(),
        })),
        Match.when({ type: "list-user-invites" }, async (): Promise<Response> => ({
          id,
          type: "user-invites",
          invites: await users.invites(),
        })),
        Match.when({ type: "invite-user" }, async ({ email, role }): Promise<Response> => {
          const invited = await users.invite(email, role);
          log.info({ action: "Chef user invited", inviteId: invited.invite.id, role });

          return { id, type: "user-invited", ...invited };
        }),
        Match.when({ type: "revoke-user-invite" }, async ({ inviteId }): Promise<Response> => {
          await users.revokeInvite(inviteId);

          return { id, type: "user-invites", invites: await users.invites() };
        }),
        Match.when({ type: "remove-user" }, async ({ userId }): Promise<Response> => {
          await users.remove(connection, userId);
          log.info({ action: "Chef user removed", userId });

          return { id, type: "users", users: await users.users() };
        }),
        Match.when({ type: "setup-code" }, async (): Promise<Response> => ({
          id,
          type: "setup-code",
          code: users.pendingSetupCode(),
        })),
        Match.exhaustive,
      ),
    );

    if (reply.type === "signed-in")
      log.info({ action: "Chef user signed in", userId: reply.user.id, deviceId: reply.device.id });

    send(reply);

    return sent;
  });
