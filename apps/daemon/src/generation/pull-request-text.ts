import { mkdir, realpath } from "node:fs/promises";
import { join } from "node:path";

import type { Database } from "@chef/database";
import type { WritePullRequestCommand } from "@chef/protocol";
import { Effect, Option, Schema } from "effect";

import type { AgentAccountManager } from "../agents/accounts";
import { EngineRegistry } from "../engines/registry";
import { repositoryBranch } from "../forge/items";
import { baseRef, refreshRemoteBranch } from "../forge/local-branch";
import { attempt, runPromise } from "../shared/errors";
import { ThreadError } from "../threads/errors";
import { git } from "../workspaces/git";
import { makeGenerate, type Generate } from "./generation";
import { GenerationRequests, type GenerationRequestsConfig } from "./requests";

const pullRequestTextRequests: GenerationRequestsConfig = {
  timeout: 120_000,
  messages: {
    busy: "This description is already being written.",
    stopped: "Stopped.",
    timedOut: "The AI took too long. Try again or pick a faster model.",
    failed: "Couldn't write the description. Try again.",
  },
};

const diffLimit = 60_000;
const logLimit = 12_000;
const maxDiffBytes = 16 * 1024 * 1024;

const Written = Schema.Struct({ title: Schema.String, body: Schema.String });

const writtenSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "body"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: 200 },
    body: { type: "string", minLength: 1 },
  },
};

function clip(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}\n[… truncated]`;
}

export class PullRequestWriter {
  private readonly requests = new GenerationRequests(pullRequestTextRequests);
  private readonly generate: Generate;

  constructor(
    private readonly database: Database,
    private readonly dataDirectory: string,
    private readonly accounts: AgentAccountManager,
  ) {
    this.generate = makeGenerate(database);
  }

  cancel(requestId: string): void {
    this.requests.cancel(requestId);
  }

  close(): void {
    this.requests.close();
  }

  write(command: WritePullRequestCommand): Promise<{ title: string; body: string }> {
    return this.requests.run(command.requestId, async (signal) => {
      const { mission, repositoryPath } = await repositoryBranch(
        this.database,
        command.repository,
        command.head,
      );

      const path = mission?.workspace.workspacePath ?? repositoryPath;

      if (!path) throw new ThreadError("This repository isn't in one of your projects anymore.");

      const base = await baseRef(path, command.base, signal);

      if (!mission) await refreshRemoteBranch(path, command.head, signal);

      const head = mission ? `refs/heads/${command.head}` : `refs/remotes/origin/${command.head}`;
      const read = (args: string[]) =>
        runPromise(
          attempt(() => git(path, args, signal, maxDiffBytes, 15_000)).pipe(
            Effect.map((output) => output.toString("utf8").trim()),
            Effect.mapError(
              () => new ThreadError("Couldn't read the changes on this branch. Try again."),
            ),
          ),
        );

      const options = ["--no-color", "--no-ext-diff", "--find-renames", "--unified=2"];
      const log = await read(["log", "--reverse", "--format=%s%n%b", `${base}..${head}`]);
      const stat = await read(["diff", ...options, "--stat=100", `${base}...${head}`]);
      const diff = await read(["diff", ...options, `${base}...${head}`]);

      if (!log && !diff) throw new ThreadError("This branch has no changes to describe.");

      const history = await read(["log", "-12", "--no-merges", "--format=%s", base]);
      const snapshot = await this.database.snapshot();
      const writers = snapshot.agentAccounts.filter(
        (account) =>
          EngineRegistry.find(account.harnessId)?.capabilities.tools.structuredOutput === true,
      );

      const owner = snapshot.missions.find((item) => item.id === mission?.missionId);
      const account =
        writers.find((item) => item.id === owner?.agentAccountId) ?? writers[0] ?? null;

      if (!account)
        throw new ThreadError(
          "Add or turn on an agent account in Settings to write descriptions with AI.",
        );

      const agent = await this.accounts.resolve(account.id);
      const scratch = join(this.dataDirectory, "pull-request-text");
      await mkdir(scratch, { recursive: true, mode: 0o700 });
      const name = command.repository.provider === "gitlab" ? "merge request" : "pull request";

      const instructions = [
        `You write the title and description of the ${name} for the changes below.`,
        "The title is one line of at most 72 characters with no trailing period. Say what the change does for its user or codebase. Match the convention of the repository's recent commit titles when they share one.",
        "The description is Markdown. Say what changes and why, then how to check it when the changes show that. Keep it short, don't list every file, and don't invent motives, test results or links the changes don't show.",
        ...(command.body.trim()
          ? [
              "Start from the current description below. It may be the repository's template: keep its headings and checklists, fill what the changes answer, never tick a box you can't verify, and keep any detail the author already wrote.",
              "<current-description>",
              command.body.trim(),
              "</current-description>",
            ]
          : []),
        ...(command.title.trim() ? [`<current-title>${command.title.trim()}</current-title>`] : []),
        "Return only the structured result. Do not use tools.",
        ...(history ? ["<recent-commits>", history, "</recent-commits>"] : []),
        `<branch>${command.head} into ${command.base}</branch>`,
        "<commits>",
        clip(log, logLimit),
        "</commits>",
        "<changes>",
        stat,
        clip(diff, diffLimit),
        "</changes>",
      ];

      const result = await this.generate({
        kind: "commit-message",
        agent,
        model: agent.defaultModel,
        effort: agent.defaultEffort,
        cwd: await realpath(scratch),
        signal,
        schema: writtenSchema,
        prompt: instructions.join("\n"),
        toolDenial: { message: "Writing a description can't use tools.", interrupt: true },
      });

      const decoded = Schema.decodeUnknownOption(Written)(result.structuredOutput);
      const title = Option.isSome(decoded) ? decoded.value.title.replace(/\s+/g, " ").trim() : "";

      if (Option.isNone(decoded) || !title)
        throw new ThreadError("The AI returned an unexpected result. Try again.");

      return { title, body: decoded.value.body.trim() };
    });
  }
}
