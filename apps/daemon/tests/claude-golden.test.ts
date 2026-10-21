/// <reference types="bun-types" />

import { expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { chmod, copyFile, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { Effect, Schema } from "effect";

import { attempt, runPromise } from "../src/errors";

const golden = fileURLToPath(new URL("./golden/claude-conversation-events.json", import.meta.url));

// Regenerate with UPDATE_GOLDEN=1 bun test tests/claude-golden.test.ts, then review the diff.
test("the Claude adapter persists the same ConversationEvents for recorded SDK wire scenarios", async () => {
  const execute = promisify(execFile);

  const scenarios = await runPromise(
    Effect.acquireUseRelease(
      attempt(() => mkdtemp(path.join(tmpdir(), "chef-claude-golden-node-"))),
      (directory) =>
        attempt(async () => {
          const outfile = path.join(directory, "claude-golden.mjs");
          await execute(process.execPath, [
            "build",
            fileURLToPath(new URL("./fixtures/claude-golden.ts", import.meta.url)),
            "--target=node",
            "--format=esm",
            `--outfile=${outfile}`,
            "--external",
            "better-sqlite3",
            "--external",
            "@anthropic-ai/claude-agent-sdk",
          ]);

          await symlink(
            fileURLToPath(new URL("../../../node_modules", import.meta.url)),
            path.join(directory, "node_modules"),
            "dir",
          );

          const executable = path.join(directory, "claude");
          await copyFile(
            fileURLToPath(new URL("./fixtures/controlled-claude.mjs", import.meta.url)),
            executable,
          );

          await chmod(executable, 0o700);
          const { stdout } = await execute("node", [outfile, executable], {
            timeout: 90_000,
            maxBuffer: 8 * 1024 * 1024,
          });

          return Schema.decodeUnknownSync(Schema.parseJson())(stdout);
        }),
      (directory) =>
        attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  );

  if (process.env.UPDATE_GOLDEN === "1")
    await writeFile(golden, `${JSON.stringify(scenarios, null, 2)}\n`);

  expect(scenarios).toEqual(JSON.parse(await readFile(golden, "utf8")));
}, 100_000);
