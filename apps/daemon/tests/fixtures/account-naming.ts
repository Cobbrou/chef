import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { openDatabase, type Database } from "@chef/database";
import { Effect } from "effect";

import { attempt, runPromise } from "../../src/shared/errors";

const names = async (database: Database) =>
  (await database.snapshot()).agentAccounts.map((account) => account.name);

async function exercise(database: Database) {
  const [seeded] = (await database.snapshot()).agentAccounts;

  assert.ok(seeded);
  assert.equal(seeded.name, "Pi");

  const second = await database.createAgentAccount(null);
  const third = await database.createAgentAccount(null);
  const typed = await database.createAgentAccount("  Team  ");

  assert.deepEqual(await names(database), ["Pi", "Account 2", "Account 3", "Team"]);

  assert.equal(
    (await database.nameAgentAccountFromLogin(seeded.id, "ada@example.com"))?.name,
    "ada@example.com",
    "the account Chef seeded takes the first login's name",
  );

  assert.equal(
    await database.nameAgentAccountFromLogin(seeded.id, "grace@example.com"),
    null,
    "a login-named account keeps its name on a later sign-in",
  );

  assert.equal(
    (await database.nameAgentAccountFromLogin(second.id, "ada@example.com"))?.name,
    "ada@example.com (2)",
    "the same login on another account gets a numbered name",
  );

  assert.equal(
    await database.nameAgentAccountFromLogin(typed.id, "grace@example.com"),
    null,
    "a name the user typed is never replaced",
  );

  assert.equal(await database.renameAgentAccount(third.id, "Work"), true);
  assert.equal(
    await database.nameAgentAccountFromLogin(third.id, "grace@example.com"),
    null,
    "renaming an automatic name makes it the user's",
  );

  assert.equal(
    (await database.createAgentAccount(null)).name,
    "Account 5",
    "the next automatic name skips names in use",
  );

  assert.deepEqual(await names(database), [
    "ada@example.com",
    "ada@example.com (2)",
    "Work",
    "Team",
    "Account 5",
  ]);
}

await runPromise(
  Effect.acquireUseRelease(
    attempt(() => mkdtemp(path.join(tmpdir(), "chef-account-naming-"))),
    (directory) =>
      Effect.gen(function* () {
        const filename = path.join(directory, "chef.sqlite");

        yield* Effect.acquireUseRelease(
          attempt(() => openDatabase(filename)),
          (database) => attempt(() => exercise(database)),
          (database) => attempt(() => database.close()).pipe(Effect.orDie),
        );

        yield* Effect.acquireUseRelease(
          attempt(() => openDatabase(filename)),
          (database) =>
            attempt(async () =>
              assert.equal(
                await database.nameAgentAccountFromLogin(
                  (await database.snapshot()).agentAccounts[0]!.id,
                  "someone@example.com",
                ),
                null,
                "reopening never marks a login-named account automatic again",
              ),
            ),
          (database) => attempt(() => database.close()).pipe(Effect.orDie),
        );
      }),
    (directory) =>
      attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
  ),
);

process.stdout.write("Accounts are named automatically, then after their login.\n");
