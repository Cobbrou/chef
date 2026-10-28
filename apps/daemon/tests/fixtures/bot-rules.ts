import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { botTemplates } from "@chef/domain";
import type { Response } from "@chef/protocol";
import { Effect } from "effect";

import { withDaemon } from "./daemon-client";

const environment = { ...process.env };

delete environment.CHEF_DAEMON_MANAGED;

const [developer] = botTemplates;

const snapshotOf = (response: Response) => {
  assert.ok(response.type === "snapshot", JSON.stringify(response));

  return response.snapshot;
};

const botOf = (response: Response) => {
  assert.ok(response.type === "bot", JSON.stringify(response));

  return response.bot;
};

await Effect.runPromise(
  Effect.acquireUseRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "chef-bot-rules-"))),
    (dataDir) =>
      Effect.gen(function* () {
        const ids = yield* withDaemon(dataDir, environment, (daemon) =>
          Effect.gen(function* () {
            const client = yield* daemon.unix();
            const a = botOf(
              yield* client.request({ type: "create-bot", ...developer!, name: "A" }),
            );
            const b = botOf(
              yield* client.request({ type: "create-bot", ...developer!, name: "B" }),
            );

            // B leads the order so a stale default on A would show once A comes back.
            yield* client.request({ type: "reorder-bots", botIds: [b.id, a.id] });
            const chosen = snapshotOf(
              yield* client.request({ type: "set-default-bot", botId: a.id }),
            );
            assert.equal(chosen.defaultBotId, a.id);

            const archived = snapshotOf(
              yield* client.request({ type: "archive-bot", botId: a.id, archived: true }),
            );

            assert.equal(archived.defaultBotId, b.id, "archiving the default falls back");

            client.close();

            return { a: a.id, b: b.id };
          }),
        );

        yield* withDaemon(dataDir, environment, (daemon) =>
          Effect.gen(function* () {
            const client = yield* daemon.unix();
            const restored = snapshotOf(yield* client.request({ type: "snapshot" }));
            assert.equal(restored.defaultBotId, ids.b, "the archived default stays cleared");

            const back = snapshotOf(
              yield* client.request({ type: "archive-bot", botId: ids.a, archived: false }),
            );

            assert.deepEqual(
              back.bots.map((bot) => bot.id),
              [ids.b, ids.a],
            );
            assert.equal(back.defaultBotId, ids.b, "un-archiving doesn't restore the old default");

            client.close();
          }),
        );
      }),
    (dataDir) => Effect.promise(() => rm(dataDir, { recursive: true, force: true })),
  ),
);

console.log("Bot rules hold across restarts.");
