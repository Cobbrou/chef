import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { openDatabase } from "@chef/database";
import {
  type Bot,
  isThreadUnread,
  type Mission,
  type MissionOrigin,
  type MissionReportKind,
  type ThreadEvent,
} from "@chef/domain";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
  type Context,
  type FauxResponseStep,
} from "@earendil-works/pi-ai";
import { Effect } from "effect";

import { attempt, runPromise } from "../../src/shared/errors";
import {
  act,
  fauxModel,
  held,
  isolate,
  piAccounts,
  reply,
  said,
  scriptedPi,
  terminal,
  Threads,
  type RunStatus,
} from "../controlled-pi";

type MessageStart = Extract<ThreadEvent, { type: "message-start" }>;

const lastUser = (context: Context) =>
  said(context.messages.findLast((message) => message.role === "user"));

const afterTool = (context: Context) => context.messages.at(-1)?.role === "toolResult";

await runPromise(
  Effect.acquireUseRelease(
    attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-mission-reports-")))),
    (directory) =>
      attempt(async () => {
        await isolate(directory);

        const dataDirectory = path.join(directory, "data");
        await mkdir(dataDirectory, { mode: 0o700 });
        const database = await openDatabase(path.join(directory, "chef.sqlite"));

        await runPromise(
          attempt(async () => {
            const pi = scriptedPi();
            const { accounts, agentAccountId } = await piAccounts(database, dataDirectory, pi);

            const agent = (name: string) =>
              database.createBot({
                id: randomUUID(),
                name,
                title: `${name} cook`,
                description: "",
                instructions: "",
                image: null,
                avatar: null,
                harnessId: "pi",
                agentAccountId,
                model: null,
                effort: null,
                approvalMode: "auto",
                skills: { type: "all" },
                mcpServers: [],
                availability: { type: "everywhere" },
                createdAt: new Date().toISOString(),
                archivedAt: null,
              });

            const sous = await agent("Sous");
            const chief = await agent("Chief");
            const busyGate = path.join(directory, "busy-gate");
            const answers = new Map<string, string>();
            const seen: string[] = [];
            const stopped = held();

            const route: FauxResponseStep = (context, ...rest) => {
              const last = lastUser(context);

              if (last.includes("fixture:cellar")) return stopped.step(context, ...rest);

              if (last.includes("Chef reports on")) {
                seen.push(last);
                const answer = [...answers].find(([marker]) => last.includes(marker));

                return reply(answer?.[1] ?? "");
              }

              if (last.includes("fixture:busy"))
                return afterTool(context)
                  ? reply("Back from the pass.")
                  : act(
                      fauxToolCall("bash", {
                        command: `while [ ! -e '${busyGate}' ]; do sleep 0.02; done`,
                      }),
                    );

              if (last.includes("fixture:stove"))
                return fauxAssistantMessage([], {
                  stopReason: "error",
                  errorMessage: "The stove broke.",
                });

              if (last.includes("fixture:knife"))
                return afterTool(context)
                  ? reply("Knife sharpened.")
                  : act(fauxToolCall("bash", { command: "printf sharp" }, { id: "sharpen" }));

              const dish = /fixture:(\w+)/.exec(last)?.[1];

              assert.ok(dish, `Pi answered a scripted turn: ${last.slice(-200)}`);

              return fauxAssistantMessage([fauxText(`The ${dish} is ready.`)]);
            };

            pi.script(...Array.from({ length: 200 }, () => route));

            const timing = { groupingMs: 400, waitingMs: 300 };
            let threads = new Threads(database, dataDirectory, accounts, {
              answered: new Set(["sharpen"]),
              reportTiming: timing,
            });

            const start = (
              on: Threads,
              prompt: string,
              ownerBotId: string | null,
              options: { approvalMode?: "auto" | "ask"; startedFrom?: MissionOrigin } = {},
            ) =>
              on.manager.start(
                {
                  type: "start-mission",
                  projectId: null,
                  agentAccountId,
                  model: fauxModel,
                  effort: null,
                  approvalMode: options.approvalMode ?? "auto",
                  mode: "checkout",
                  prompt,
                  context: { mentions: [], attachmentIds: [] },
                  ownerBotId,
                },
                { startedFrom: options.startedFrom ?? null },
              );

            const chatOf = async (bot: Bot) => {
              const threadId = await database.agentChat(bot.id);

              assert.ok(threadId, `${bot.name} has a chat.`);

              return threadId;
            };

            const reportsIn = (on: Threads, threadId: string | null) =>
              on.events.filter(
                (event): event is MessageStart =>
                  event.type === "message-start" &&
                  event.role === "user" &&
                  event.author?.type === "chef" &&
                  threadId !== null &&
                  on.threadOf.get(event.runId) === threadId,
              );

            const reported = (on: Threads, threadId: string | null) =>
              reportsIn(on, threadId).flatMap((event) =>
                (event.context?.reports ?? []).map((report) => [report.missionId, report.kind]),
              );

            const reportFor = async (
              on: Threads,
              bot: Bot,
              mission: Pick<Mission, "id">,
              kind: MissionReportKind,
            ) => {
              await on.settle(async () => (await database.agentChat(bot.id)) !== null);
              const threadId = await chatOf(bot);
              const carries = (event: MessageStart) =>
                event.context?.reports?.some(
                  (report) => report.missionId === mission.id && report.kind === kind,
                ) ?? false;

              const message = await on.next(
                (event): event is MessageStart =>
                  event.type === "message-start" &&
                  event.author?.type === "chef" &&
                  on.threadOf.get(event.runId) === threadId &&
                  carries(event),
              );

              return { threadId, message };
            };

            const runEnded = (on: Threads, runId: string) =>
              on.next(
                (event): event is RunStatus =>
                  event.type === "run-status" &&
                  event.runId === runId &&
                  terminal.has(event.status),
              );

            const replied = (on: Threads, runId: string) =>
              on.events.some(
                (event) =>
                  event.type === "message-start" &&
                  event.role === "assistant" &&
                  event.runId === runId,
              );

            const quiet = await start(threads, "Sweep the floor fixture:floor", null);

            await threads.completed(quiet);

            const soup = await start(threads, "Plate the soup fixture:soup", sous.id);

            await threads.completed(soup);
            const done = await reportFor(threads, sous, soup, "done");

            assert.equal((await runEnded(threads, done.message.runId)).status, "completed");
            assert.ok(
              seen.some((prompt) => prompt.includes("The soup is ready.")),
              "the report carries the owner's final message",
            );

            assert.equal(
              replied(threads, done.message.runId),
              false,
              "the agent may end a report's turn without replying",
            );

            const chat = (await database.snapshot()).threads.find(
              (thread) => thread.id === done.threadId,
            );

            assert.ok(chat && !isThreadUnread(chat), "a silent report turn leaves the chat read");

            answers.set("The stove broke.", "The stove broke; I'll get it fixed.");
            const stove = await start(threads, "Light the stove fixture:stove", sous.id);

            assert.equal((await threads.ended(stove.id)).status, "failed");
            const failed = await reportFor(threads, sous, stove, "failed");

            assert.equal((await runEnded(threads, failed.message.runId)).status, "completed");
            assert.ok(seen.some((prompt) => prompt.includes("The stove broke.")));
            assert.ok(replied(threads, failed.message.runId), "the agent tells the user");

            const knife = await start(threads, "Sharpen the knife fixture:knife", sous.id, {
              approvalMode: "ask",
            });

            const approval = await threads.approval("sharpen");

            assert.deepEqual(
              threads.manager.waitingApprovals().map((waiting) => waiting.approvalId),
              [approval.approvalId],
              "the snapshot lists the decision the mission waits on",
            );

            const waiting = await reportFor(threads, sous, knife, "waiting");

            await runEnded(threads, waiting.message.runId);

            assert.ok(
              seen.some((prompt) => prompt.includes("printf sharp")),
              "the waiting report says what the mission needs",
            );

            assert.deepEqual(threads.outcomes(knife.id), [], "the mission still waits");
            await threads.manager.respond(knife.id, approval.approvalId, "allow");
            await threads.completed(knife);
            await runEnded(threads, (await reportFor(threads, sous, knife, "done")).message.runId);
            assert.deepEqual(threads.manager.waitingApprovals(), []);

            const bread = await start(threads, "Bake the bread fixture:bread", sous.id, {
              startedFrom: { type: "agent-chat", botId: chief.id },
            });

            await threads.completed(bread);

            for (const bot of [sous, chief])
              await runEnded(threads, (await reportFor(threads, bot, bread, "done")).message.runId);

            const busy = await threads.manager.sendToAgent({
              type: "send-agent-message",
              botId: sous.id,
              prompt: "Hold the pass fixture:busy",
              context: { mentions: [], attachmentIds: [] },
            });

            assert.equal(busy.delivery, "started");
            await threads.next(
              (event): event is Extract<ThreadEvent, { type: "tool-activity" }> =>
                event.type === "tool-activity" &&
                event.status === "running" &&
                threads.threadOf.get(event.runId) === busy.threadId,
            );

            const busyRun = threads.events.find(
              (event) =>
                event.type === "message-start" &&
                event.role === "user" &&
                threads.threadOf.get(event.runId) === busy.threadId &&
                event.author === undefined,
            )?.runId;

            const [salad, pie] = await Promise.all([
              start(threads, "Toss the salad fixture:salad", sous.id),
              start(threads, "Bake the pie fixture:pie", sous.id),
            ]);

            await Promise.all([threads.completed(salad), threads.completed(pie)]);
            const grouped = await reportFor(threads, sous, salad, "done");

            assert.equal(grouped.message.runId, busyRun, "reports reach the running turn");
            assert.deepEqual(
              grouped.message.context?.reports?.map((report) => report.missionId).toSorted(),
              [salad.id, pie.id].toSorted(),
              "reports close together are grouped into one message",
            );

            await writeFile(busyGate, "");
            assert.equal((await runEnded(threads, grouped.message.runId)).status, "completed");

            assert.deepEqual(
              reported(threads, await chatOf(chief)),
              [[bread.id, "done"]],
              "an agent hears only about missions it owns or started",
            );

            assert.ok(
              !reported(threads, await chatOf(sous)).some(([missionId]) => missionId === quiet.id),
              "a mission with no agent reports to no one",
            );

            assert.deepEqual(await database.undeliveredReports(), []);
            await threads.manager.close();
            assert.deepEqual(threads.failures, []);

            const restartTiming = { groupingMs: 60_000, waitingMs: 60_000 };

            threads = new Threads(database, dataDirectory, accounts, {
              reportTiming: restartTiming,
            });

            const tart = await start(threads, "Bake the tart fixture:tart", sous.id);

            await threads.completed(tart);

            const cellar = await start(threads, "Stock the cellar fixture:cellar", sous.id);

            await stopped.reached;
            await threads.manager.close();
            assert.deepEqual(threads.outcomes(cellar.id), ["interrupted"]);

            const booted = await database.beginThreadRun(
              { ...cellar, id: randomUUID(), name: "Larder" },
              randomUUID(),
              "Fill the larder.",
              true,
              { mentions: [], attachmentIds: [] },
            );

            await database.interruptThreadRuns();

            const saved = await database.undeliveredReports(sous.id);

            assert.deepEqual(
              saved.map((report) => [report.missionId, report.kind]),
              [
                [tart.id, "done"],
                [cellar.id, "failed"],
                [booted.at(0)?.missionId, "failed"],
              ],
              "reports are saved before delivery, interrupted turns included",
            );

            threads = new Threads(database, dataDirectory, accounts, { reportTiming: timing });
            await threads.manager.recover();
            const recovered = await reportFor(threads, sous, tart, "done");

            assert.deepEqual(
              recovered.message.context?.reports?.map((report) => report.reportId),
              saved.map((report) => report.id),
              "after a restart the saved reports go out together",
            );

            await runEnded(threads, recovered.message.runId);
            assert.deepEqual(await database.undeliveredReports(), []);
            assert.ok(
              seen.some(
                (prompt) => prompt.includes("Stock the cellar") || prompt.includes("interrupted"),
              ),
            );

            await threads.manager.recover();
            assert.equal(reportsIn(threads, recovered.threadId).length, 1, "delivered once");
            await threads.manager.close();
            assert.deepEqual(threads.failures, []);
          }).pipe(Effect.ensuring(attempt(() => database.close()).pipe(Effect.orDie))),
        );

        process.stdout.write(
          "Missions reported done, failed and waiting to their owner's chat, grouped, into a running turn, to the agent that started them, never without an owner, and across a restart.\n",
        );
      }),
    (directory) =>
      attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
  ),
);
