import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { openDatabase } from "@chef/database";
import type { AgentAccountLogin, ThreadEvent } from "@chef/domain";
import { Effect, Result, Schema } from "effect";

import { AgentAccountLogins } from "../../src/agents/account-logins";
import { LiveSessions } from "../../src/agents/live-sessions";
import { PiExtensions } from "../../src/engines/pi/extensions";
import { attempt, runPromise } from "../../src/shared/errors";
import { Threads, createPantry, isolate, piAccounts, scriptedPi } from "../controlled-pi";

const hydrogen = "antigravity-bridge/gemini-4-hydrogen";
const shelf = "quince-7731";

const LogEntry = Schema.fromJsonString(
  Schema.Struct({
    args: Schema.optional(Schema.Array(Schema.String)),
    cwd: Schema.optional(Schema.String),
    pid: Schema.optional(Schema.Number),
    prompt: Schema.optional(Schema.String),
    steered: Schema.optional(Schema.String),
    tool: Schema.optional(Schema.String),
    decision: Schema.optional(Schema.String),
    reason: Schema.optional(Schema.String),
  }),
);

const decodeLogEntry = Schema.decodeUnknownSync(LogEntry);

const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false,
  );

const alive = (pid: number): boolean => Result.isSuccess(Result.try(() => process.kill(pid, 0)));

const said = (threads: Threads, missionId: string): string => {
  const replies = new Set(
    threads.events.flatMap((event) =>
      event.type === "message-start" && event.role === "assistant" && event.missionId === missionId
        ? [event.messageId]
        : [],
    ),
  );

  return threads.events
    .flatMap((event) =>
      event.type === "message-delta" && replies.has(event.messageId) ? [event.text] : [],
    )
    .join("");
};

type Approval = Extract<ThreadEvent, { type: "approval-requested" }>;

const approvalFor = (threads: Threads, command: string): Promise<Approval> =>
  threads.next(
    (event): event is Approval =>
      event.type === "approval-requested" && event.input.includes(command),
  );

await runPromise(
  Effect.acquireUseRelease(
    attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-pi-agy-")))),
    (directory) =>
      attempt(async () => {
        const plugin = process.env.CHEF_TEST_PLUGIN;
        const scripted = process.env.CHEF_TEST_AGY;

        assert.ok(plugin && scripted, "the test runner names the plug-in and the scripted agy.");
        await isolate(directory);

        const repository = await createPantry(directory);
        const dataDirectory = path.join(directory, "data");
        const bin = path.join(directory, "bin");
        const state = path.join(directory, "agy");
        const shelfFile = path.join(repository.repositoryPath, "shelf.txt");

        for (const folder of [dataDirectory, bin, state]) await mkdir(folder, { mode: 0o700 });
        await writeFile(shelfFile, shelf);

        const systemPath = process.env.PATH;

        process.env.CHEF_TOOLS_PATH_ONLY = "1";
        process.env.CHEF_TEST_AGY_STATE = state;

        const agyLog = async () =>
          (await readFile(path.join(state, "agy.log"), "utf8"))
            .trim()
            .split("\n")
            .map((line) => decodeLogEntry(line));

        const database = await openDatabase(path.join(directory, "chef.sqlite"));

        await runPromise(
          attempt(async () => {
            const extensions = new PiExtensions({ dataDirectory, database });

            await extensions.install(plugin);

            const pi = scriptedPi();
            const { accounts, agentAccountId } = await piAccounts(
              database,
              dataDirectory,
              pi,
              extensions,
            );

            const account = await accounts.piAccount(agentAccountId);
            const published: AgentAccountLogin[] = [];
            const settled = Promise.withResolvers<AgentAccountLogin>();
            const logins = new AgentAccountLogins(accounts, (login) => {
              published.push(login);

              const prompt = login.provider?.prompt;

              if (prompt) logins.answer(agentAccountId, prompt.id, "4/code");
              if (login.status !== "waiting" && published.some(({ url }) => url !== null))
                settled.resolve(login);
            });

            const signIn = { providerId: "antigravity-bridge", method: "oauth" } as const;
            const offered = (await accounts.providers(agentAccountId)).providers.find(
              ({ id }) => id === "antigravity-bridge",
            );

            assert.deepEqual(
              [offered?.name, offered?.oauth, offered?.configured],
              ["Antigravity CLI", true, false],
            );

            process.env.PATH = path.dirname(process.execPath);

            const runtime = await account.models();

            await assert.rejects(
              runtime.login("antigravity-bridge", "oauth", {
                signal: new AbortController().signal,
                prompt: async () => "",
                notify: () => undefined,
              }),
              /can't find the Antigravity CLI/,
            );

            await writeFile(
              path.join(bin, "agy"),
              `#!/bin/sh\nexec '${process.execPath}' '${scripted}' "$@"\n`,
              { mode: 0o755 },
            );

            process.env.PATH = [bin, systemPath].join(path.delimiter);

            await logins.start(agentAccountId, signIn);

            const login = await settled.promise;

            assert.equal(login.status, "completed", login.message ?? "");
            assert.ok(
              published.some(({ url }) => url?.startsWith("https://accounts.google.com/")),
              "Chef never showed Google's sign-in page",
            );

            assert.deepEqual(
              (await account.availableModels())
                .filter(({ provider }) => provider === "antigravity-bridge")
                .map(({ id, name }) => [id, name]),
              [
                ["default", "Antigravity default"],
                ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
                ["claude-opus-4-6-thinking", "Claude Opus 4.6 (Thinking)"],
              ],
            );

            const projectId = await database.createProject("Pantry", [repository]);
            const kept = new LiveSessions();
            const threads = new Threads(database, dataDirectory, accounts, { sessions: kept });

            const start = (prompt: string) =>
              threads.manager.start({
                type: "start-mission",
                projectId,
                agentAccountId,
                model: hydrogen,
                effort: "high",
                approvalMode: "ask",
                mode: "checkout",
                prompt,
                context: { mentions: [], attachmentIds: [] },
              });

            const send = (missionId: string, prompt: string) =>
              threads.manager.send({
                type: "send-message",
                missionId,
                prompt,
                model: hydrogen,
                effort: "high",
                approvalMode: "ask",
                context: { mentions: [], attachmentIds: [] },
              });

            const mission = await start("Use the shelf");
            const removal = await approvalFor(threads, "rm shelf.txt");

            assert.equal(removal.toolName, "Bash");
            assert.equal(
              await exists(shelfFile),
              true,
              "agy ran a command before Chef approved it",
            );

            await send(mission.id, "Keep the lid on");
            await threads.manager.respond(mission.id, removal.approvalId, "deny");

            const label = await approvalFor(threads, "label.txt");

            await threads.manager.respond(mission.id, label.approvalId, "allow");
            await threads.completed(mission);

            assert.equal(await exists(shelfFile), true, "a denied command still ran");
            assert.equal(
              await readFile(path.join(repository.repositoryPath, "label.txt"), "utf8"),
              "labelled\n",
            );

            assert.match(said(threads, mission.id), /Looking at the shelf\./);
            assert.match(said(threads, mission.id), new RegExp(`holds ${shelf} and stays`));

            const tools = threads.events.flatMap((event) =>
              event.type === "tool-activity" && event.status !== "pending"
                ? [[event.toolName, event.status]]
                : [],
            );

            assert.ok(
              tools.some(([name, status]) => name === "antigravity_read" && status === "completed"),
              JSON.stringify(tools),
            );

            const first = await agyLog();
            const spawned = first.find(({ args }) => args !== undefined);

            assert.equal(spawned?.cwd, repository.repositoryPath);
            assert.ok(spawned.args?.join(" ").includes("--model gemini-4-hydrogen-high"));
            assert.ok(!spawned.args.includes("--conversation"));
            assert.ok(!first.some(({ prompt }) => prompt?.includes("## Talking to the user")));
            assert.ok(first.some(({ steered }) => steered?.includes("Keep the lid on")));
            assert.deepEqual(
              first.flatMap(({ tool, decision }) => (tool ? [[tool, decision]] : [])),
              [
                ["read_file", "auto_approve"],
                ["run_command", "deny"],
                ["run_command", "auto_approve"],
              ],
            );

            const before = threads.events.length;

            await kept.close();
            await send(mission.id, "And the jars?");
            assert.equal((await threads.ended(mission.id, before)).status, "completed");

            const second = (await agyLog()).slice(first.length);

            assert.ok(
              second[0]?.args
                ?.join(" ")
                .includes("--conversation 0b8c3e1a-2d4f-4a6b-8c9d-1e2f3a4b5c6d"),
              JSON.stringify(second[0]),
            );

            assert.ok(second[1]?.prompt?.includes("And the jars?"));
            assert.ok(!second[1].prompt.includes("Use the shelf"), "the follow-up resent history");

            const hanging = await start("Hang now");

            await threads.settle(async () => said(threads, hanging.id).includes("Waiting"));

            const pid = (await agyLog()).findLast((entry) => entry.pid !== undefined)?.pid;

            assert.ok(pid);
            await threads.manager.cancel(hanging.id);
            await threads.ended(hanging.id);
            await kept.close();
            assert.equal(alive(pid), false, "Stop left agy running");

            await rm(path.join(state, "signed-in"));

            const signedOut = await start("Hello");
            const status = await threads.ended(signedOut.id);

            assert.equal(status.status, "failed");
            assert.match(status.message ?? "", /isn't signed in/);

            await kept.close();
            await logins.close();
          }).pipe(Effect.ensuring(attempt(() => database.close()).pipe(Effect.orDie))),
        );

        process.stdout.write("Antigravity bridge: signed in, gated, resumed, steered, stopped.\n");
      }),
    (directory) =>
      attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
  ),
);
