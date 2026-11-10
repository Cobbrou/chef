import { realpath } from "node:fs/promises";

import type { Database } from "@chef/database";
import { skillContentLimit, skillDescriptionLimit, type SkillAssist } from "@chef/domain";
import type { ImproveSkillCommand } from "@chef/protocol";
import { Option, Schema } from "effect";

import { AgentAccountError, type AgentAccountManager } from "./agent-accounts";
import { EngineOptionUnsupported } from "./engines/EngineOptions";
import { describe } from "./rephrase";
import {
  findLocalSkill,
  readSkillDocument,
  SkillError,
  updateSkill,
  type SkillLocation,
} from "./skills";
import { ThreadError, type ThreadManager } from "./threads";
import { makeGenerate, type Generate } from "./threads/Generation";
import { GenerationRequests, type GenerationRequestsConfig } from "./threads/GenerationRequests";

export const skillRequests: GenerationRequestsConfig = {
  timeout: 180_000,
  messages: {
    busy: "This skill is already being improved.",
    stopped: "Stopped.",
    timedOut: "The AI took too long. Try a narrower request or a faster model.",
    failed: "Couldn't improve the skill. Try again.",
  },
};

const readOnlyTools = ["Read", "Grep", "Glob"] as const;

const Improved = Schema.Struct({
  markdown: Schema.String,
  description: Schema.NullOr(Schema.String),
});

const improvedSchema = {
  type: "object",
  additionalProperties: false,
  required: ["markdown", "description"],
  properties: {
    markdown: { type: "string", minLength: 1 },
    // SAFETY: Pi validates submit_result against this schema and asks the model to retry, so the description length is checked after decoding to report it instead.
    description: { type: ["string", "null"] },
  },
};

type ImprovedSkill = { markdown: string; description: string | null };

type Job = Omit<Extract<SkillAssist, { status: "working" }>, "status">;

const tooLong = `The AI's version is longer than ${skillContentLimit.toLocaleString("en-US")} characters. Ask for something shorter.`;

const shuttingDown = "The local service is shutting down.";

const selectionChanged =
  "The selected text changed while the AI was working, so nothing was applied. Select it again and retry.";

export interface SkillAssistantEvents {
  changed(): Promise<void>;
  reportError(cause: unknown): void;
}

// SAFETY: mirrors DraftAssistant; the job outlives the request that started it and lives here until Stop, Done, a newer job or the skill's removal replaces it, and a daemon restart drops it.
export class SkillAssistant {
  private readonly requests = new GenerationRequests(skillRequests);
  private readonly generate: Generate;
  private readonly jobs = new Map<string, SkillAssist>();
  private readonly running = new Set<Promise<void>>();
  private closed = false;

  constructor(
    database: Database,
    private readonly location: SkillLocation,
    private readonly accounts: AgentAccountManager,
    private readonly threads: ThreadManager,
    private readonly events: SkillAssistantEvents,
  ) {
    this.generate = makeGenerate(database);
  }

  assists(): ReadonlyArray<SkillAssist> {
    return [...this.jobs.values()];
  }

  async start(command: ImproveSkillCommand): Promise<void> {
    const job: Job = {
      name: command.name,
      requestId: command.requestId,
      instruction: command.instruction,
      selection: command.selection?.trim() ? command.selection : null,
    };

    await findLocalSkill(this.location, job.name);

    if (this.closed) throw new ThreadError(shuttingDown);
    if (this.jobs.get(job.name)?.status === "working")
      throw new ThreadError(skillRequests.messages.busy);

    this.jobs.set(job.name, { status: "working", ...job });

    const run: Promise<void> = this.requests
      .run(job.requestId, async (signal) => this.write(job, await this.improve(command, signal)))
      .then(
        (next) => next,
        (failure): SkillAssist => ({
          status: "failed",
          ...job,
          message: this.messageOf(failure),
        }),
      )
      .then((next) => this.settle(job, next))
      .catch((cause) => this.events.reportError(cause))
      .finally(() => this.running.delete(run));

    this.running.add(run);
  }

  cancel(requestId: string): boolean {
    const assist = [...this.jobs.values()].find((item) => item.requestId === requestId);

    if (!assist) return false;
    this.jobs.delete(assist.name);

    if (assist.status === "working") this.requests.cancel(requestId);

    return true;
  }

  forget(name: string): void {
    const assist = this.jobs.get(name);

    if (assist) this.cancel(assist.requestId);
  }

  close(): Promise<void> {
    this.closed = true;
    this.jobs.clear();
    this.requests.close();

    return Promise.allSettled(this.running).then(() => undefined);
  }

  private messageOf(failure: Error): string {
    if (
      failure instanceof ThreadError ||
      failure instanceof SkillError ||
      failure instanceof AgentAccountError ||
      failure instanceof EngineOptionUnsupported
    )
      return failure.message;

    this.events.reportError(failure);

    return skillRequests.messages.failed;
  }

  private async settle(job: Job, next: SkillAssist | null): Promise<void> {
    if (this.closed || this.jobs.get(job.name)?.requestId !== job.requestId) return;

    if (next === null) this.jobs.delete(job.name);
    else this.jobs.set(job.name, next);

    await this.events.changed();
  }

  // SAFETY: the result lands on the SKILL.md stored now, not the one sent with the request; a selection is replaced only where it still appears exactly once.
  private async write(job: Job, improved: ImprovedSkill): Promise<SkillAssist | null> {
    if (this.jobs.get(job.name)?.requestId !== job.requestId) return null;

    const current = await readSkillDocument(this.location, job.name);
    let content = improved.markdown;

    if (job.selection !== null) {
      const at = current.content.indexOf(job.selection);

      if (at === -1 || current.content.includes(job.selection, at + 1))
        throw new ThreadError(selectionChanged);

      content =
        current.content.slice(0, at) +
        improved.markdown +
        current.content.slice(at + job.selection.length);

      if (content.length > skillContentLimit) throw new ThreadError(tooLong);
    }

    const description = improved.description ?? current.description;

    if (this.closed || this.jobs.get(job.name)?.requestId !== job.requestId) return null;

    await updateSkill(this.location, { name: job.name, description, content });

    return {
      status: "applied",
      ...job,
      previous: { description: current.description, content: current.content },
      redescribed: improved.description !== null,
    };
  }

  private async improve(command: ImproveSkillCommand, signal: AbortSignal): Promise<ImprovedSkill> {
    const skill = await findLocalSkill(this.location, command.name);
    const agent = await this.accounts.resolve(command.agentAccountId);
    const model = command.model ?? agent.defaultModel;
    const effort = command.effort ?? (model === agent.defaultModel ? agent.defaultEffort : null);

    const mentions = command.context?.mentions ?? [];
    const attached = await this.threads.stagedAttachments(command.context?.attachmentIds ?? []);
    const selection = command.selection?.trim() ? command.selection : null;

    const instructions = [
      "You help a developer improve an agent skill: a SKILL.md whose instructions an AI coding agent loads when a task matches the skill's description.",
      "You can read the skill's own folder (scripts, references, examples) with Read, Grep and Glob. Use them when they make the instructions more accurate. Never modify anything, never invent files you haven't seen.",
      "Apply the developer's instruction. Write in the same language as the skill. Keep every concrete detail that the instruction doesn't ask you to change. Write direct, actionable instructions for an agent, in markdown, and stay concise.",
      "Don't perform the skill or answer as a thread: return only the new instructions, without YAML frontmatter.",
      selection
        ? "Rewrite only the selected excerpt. Return the replacement for that excerpt alone in `markdown`; the rest of the skill is context."
        : "Rewrite the whole skill body and return the complete new body in `markdown`.",
      selection
        ? `Return a new one-line description (at most ${skillDescriptionLimit} characters) in \`description\` only when the instruction explicitly asks to change it; otherwise return null.`
        : `Return a new one-line description (at most ${skillDescriptionLimit} characters) in \`description\` only when the instruction asks for one or your rewrite makes the current description inaccurate; otherwise return null. The description tells the agent when to use the skill.`,
      ...(mentions.length
        ? [
            "The instruction mentions:",
            ...mentions.map(
              (mention) =>
                `- ${JSON.stringify(command.instruction.slice(mention.start, mention.end))} is ${describe(mention.target)}`,
            ),
          ]
        : []),
      ...(attached.images.length
        ? [
            "The images included with this message come with the instruction. Use what they show when they make the skill more precise.",
          ]
        : []),
      ...(attached.others.length
        ? [
            "The instruction also comes with these attached files, which you can't see: refer to them by name when relevant.",
            ...attached.others.map((attachment) => `- ${attachment.name}`),
          ]
        : []),
      "<instruction>",
      command.instruction.trim(),
      "</instruction>",
      "<name>",
      command.name,
      "</name>",
      "<description>",
      command.description,
      "</description>",
      "<skill>",
      command.content,
      "</skill>",
      ...(selection ? ["<selection>", selection, "</selection>"] : []),
    ];

    const result = await this.generate({
      kind: "skill",
      agent,
      model,
      effort,
      cwd: await realpath(skill.directory),
      signal,
      tools: readOnlyTools,
      schema: improvedSchema,
      prompt: instructions.join("\n"),
      images: attached.images,
      toolDenial: { message: "The skill assistant can only read the skill's files." },
    });

    const decoded = Schema.decodeUnknownOption(Improved)(result.structuredOutput);

    if (Option.isNone(decoded) || !decoded.value.markdown.trim())
      throw new ThreadError("The AI returned an unexpected result. Try again.");

    const markdown = decoded.value.markdown.trim();

    if (markdown.length > skillContentLimit) throw new ThreadError(tooLong);

    const description = decoded.value.description?.replace(/\s+/g, " ").trim() || null;

    if (description !== null && description.length > skillDescriptionLimit)
      throw new ThreadError(
        `The AI's description is longer than ${skillDescriptionLimit.toLocaleString("en-US")} characters. Ask for something shorter.`,
      );

    return {
      markdown,
      description: description === command.description.trim() ? null : description,
    };
  }
}
