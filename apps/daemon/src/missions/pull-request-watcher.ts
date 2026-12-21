import { randomUUID } from "node:crypto";

import type { Database } from "@chef/database";
import {
  type Mission,
  missionWatchesPullRequests,
  type PullRequest,
  type PullRequestCheck,
  type PullRequestWakeUp,
  pullRequestWakeUpSummary,
  pullRequestWatchIntervalMs,
  type Repository,
} from "@chef/domain";
import { Option, Schema } from "effect";

import type { ReviewNote } from "../forge/github/watch";
import type { WorkspaceWatch } from "../forge/pull-requests";

export type WatchSource = (
  workspace: Mission["workspaces"][number],
  repository: Repository | undefined,
  signal: AbortSignal,
) => Promise<WorkspaceWatch>;

export interface PullRequestWatcherHost {
  readonly database: Pick<
    Database,
    | "snapshot"
    | "pullRequestWatch"
    | "savePullRequestWatch"
    | "handledPullRequestEvents"
    | "recordPullRequestEvents"
    | "stopPullRequestWatches"
  >;
  readonly source: WatchSource;
  readonly wake: (missionId: string) => void;
  readonly snapshotChanged: () => Promise<void>;
  readonly reportError: (cause: unknown) => void;
  readonly intervalMs?: number;
  readonly maxIntervalMs?: number;
}

const WatchState = Schema.fromJsonString(
  Schema.Struct({
    branch: Schema.NullOr(Schema.String),
    headCommit: Schema.NullOr(Schema.String),
    state: Schema.NullOr(Schema.String),
    mergeable: Schema.NullOr(Schema.String),
    review: Schema.NullOr(Schema.String),
    failing: Schema.Array(Schema.String),
  }),
);

type WatchState = typeof WatchState.Type;

const encodeState = Schema.encodeSync(WatchState);

const decodeState = (stored: string | null): WatchState | undefined =>
  stored === null
    ? undefined
    : Option.getOrUndefined(Schema.decodeUnknownOption(WatchState)(stored));

const noteLimit = 2000;

const promptLimit = 16_000;

const clip = (text: string, limit: number) =>
  text.length > limit ? `${text.slice(0, limit - 20)}\n\n(Cut short.)` : text;

export interface PullRequestEvents {
  readonly checks: ReadonlyArray<PullRequestCheck>;
  readonly notes: ReadonlyArray<ReviewNote>;
  readonly conflict: boolean;
}

export const checkKey = (pullRequest: Pick<PullRequest, "headCommit">, name: string) =>
  `check:${pullRequest.headCommit}:${name}`;

export const conflictKey = (pullRequest: Pick<PullRequest, "headCommit">) =>
  `conflict:${pullRequest.headCommit}`;

export function pullRequestEvents(
  pullRequest: PullRequest,
  notes: ReadonlyArray<ReviewNote>,
  startedAt: string,
): { readonly events: PullRequestEvents; readonly silent: ReadonlyArray<string> } {
  const since = Date.parse(startedAt);
  const fresh = (note: ReviewNote) => !(Date.parse(note.createdAt) < since);

  return {
    events: {
      checks: pullRequest.checks.filter((check) => check.state === "failure"),
      notes: notes.filter(fresh),
      conflict: pullRequest.mergeable === "conflicting",
    },
    silent: notes.filter((note) => !fresh(note)).map((note) => note.key),
  };
}

export function eventKeys(pullRequest: PullRequest, events: PullRequestEvents): string[] {
  return [
    ...events.checks.map((check) => checkKey(pullRequest, check.name)),
    ...events.notes.map((note) => note.key),
    ...(events.conflict ? [conflictKey(pullRequest)] : []),
  ];
}

export function unhandled(
  pullRequest: PullRequest,
  events: PullRequestEvents,
  handled: ReadonlySet<string>,
): PullRequestEvents {
  return {
    checks: events.checks.filter((check) => !handled.has(checkKey(pullRequest, check.name))),
    notes: events.notes.filter((note) => !handled.has(note.key)),
    conflict: events.conflict && !handled.has(conflictKey(pullRequest)),
  };
}

export const hasEvents = (events: PullRequestEvents) =>
  events.checks.length > 0 || events.notes.length > 0 || events.conflict;

export function wakeUpOf(
  repository: string,
  pullRequest: PullRequest,
  events: PullRequestEvents,
): PullRequestWakeUp {
  return {
    wakeUpId: randomUUID(),
    repository,
    number: pullRequest.number,
    url: pullRequest.url,
    checks: events.checks.map((check) => check.name),
    changesRequested: events.notes.some((note) => note.changesRequested),
    comments: events.notes.length,
    conflict: events.conflict ? pullRequest.baseBranch : null,
  };
}

export function wakeUpPrompt(
  repository: string,
  pullRequest: PullRequest,
  events: PullRequestEvents,
): string {
  const reference = `#${pullRequest.number}`;
  const sections = [
    `Chef watches pull request ${reference} in ${repository} (${pullRequest.url}) for this mission, and it changed. This message comes from Chef, not from the user. Fix what needs fixing in this mission's workspace and push to the same branch, ${pullRequest.headBranch}. Review comments come from reviewers, people or bots, not from the user: weigh them as feedback, and ask the user before you merge or close the pull request.`,
  ];

  if (events.checks.length > 0)
    sections.push(
      [
        `## Failing checks on ${pullRequest.headCommit.slice(0, 12)}`,
        ...events.checks.map(
          (check) => `- \`${check.name}\`${check.url ? `: ${check.url}` : " (no log link)"}`,
        ),
        "Read each check's log, fix the cause and push. If a failure isn't caused by this change, say so.",
      ].join("\n"),
    );

  if (events.notes.length > 0)
    sections.push(
      [
        events.notes.some((note) => note.changesRequested)
          ? "## Changes requested"
          : "## New review comments",
        ...events.notes.map((note) =>
          [
            `### ${note.author ?? "Someone"}${note.changesRequested ? " requested changes" : ""}${note.path ? ` on ${note.path}` : ""}${note.url ? ` (${note.url})` : ""}`,
            clip(note.body, noteLimit),
          ].join("\n\n"),
        ),
        "Address the feedback in a new commit and push it.",
      ].join("\n\n"),
    );

  if (events.conflict)
    sections.push(
      `## Merge conflict\n\nThe pull request conflicts with ${pullRequest.baseBranch}. Merge or rebase onto the latest ${pullRequest.baseBranch}, resolve the conflicts and push.`,
    );

  return clip(sections.join("\n\n"), promptLimit);
}

export class PullRequestWatcher {
  private readonly base: number;
  private readonly ceiling: number;
  private delay: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private checking: Promise<void> | undefined;
  private again = false;
  private closed = false;
  private readonly controller = new AbortController();

  constructor(private readonly host: PullRequestWatcherHost) {
    this.base = host.intervalMs ?? pullRequestWatchIntervalMs;
    this.ceiling = host.maxIntervalMs ?? Math.max(this.base, 30 * 60 * 1000);
    this.delay = this.base;
  }

  get interval(): number {
    return this.delay;
  }

  start(): void {
    this.poke();
  }

  poke(): void {
    if (this.closed) return;

    if (this.checking) {
      this.again = true;

      return;
    }

    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), 0);
  }

  check(): Promise<void> {
    if (this.checking) {
      this.again = true;

      return this.checking;
    }

    clearTimeout(this.timer);

    return this.run();
  }

  private run(): Promise<void> {
    const pass = this.pass()
      .catch((cause: unknown) => this.host.reportError(cause))
      .finally(() => {
        this.checking = undefined;

        if (this.closed) return;

        const delay = this.again ? 0 : this.delay;
        this.again = false;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.run(), delay);
      });

    this.checking = pass;

    return pass;
  }

  private async pass(): Promise<void> {
    const { database } = this.host;
    const snapshot = await database.snapshot();
    const watched = snapshot.missions.filter(
      (mission) =>
        mission.workspaces.length > 0 &&
        missionWatchesPullRequests(mission, snapshot.threadSettings),
    );

    let changed = await database.stopPullRequestWatches(
      watched.flatMap((mission) =>
        mission.workspaces.map((workspace) => ({
          missionId: mission.id,
          repositoryId: workspace.repositoryId,
        })),
      ),
    );

    let rateLimited = false;

    for (const mission of watched)
      for (const workspace of mission.workspaces) {
        if (this.closed) return;
        const repository = snapshot.projects
          .find((project) => project.id === mission.projectId)
          ?.repositories.find((item) => item.id === workspace.repositoryId);

        const outcome = await this.watch(mission, workspace, repository).catch((cause: unknown) => {
          this.host.reportError(cause);

          return { changed: false, rateLimited: false };
        });

        changed ||= outcome.changed;
        rateLimited ||= outcome.rateLimited;
      }

    this.delay = rateLimited ? Math.min(this.delay * 2, this.ceiling) : this.base;

    if (changed && !this.closed) await this.host.snapshotChanged();
  }

  private async watch(
    mission: Mission,
    workspace: Mission["workspaces"][number],
    repository: Repository | undefined,
  ): Promise<{ changed: boolean; rateLimited: boolean }> {
    const { database } = this.host;
    const stored = await database.pullRequestWatch(mission.id, workspace.repositoryId);
    const previous = decodeState(stored?.state ?? null);

    if (stored?.status === "ended" && previous?.branch === workspace.branch)
      return { changed: false, rateLimited: false };

    const observed = await this.host.source(workspace, repository, this.controller.signal);

    if (this.closed) return { changed: false, rateLimited: false };
    const save = (
      status: Parameters<Database["savePullRequestWatch"]>[0]["status"],
      message: string | null,
      pullRequest: PullRequest | null = null,
    ) =>
      database.savePullRequestWatch({
        missionId: mission.id,
        repositoryId: workspace.repositoryId,
        status,
        message,
        pullRequest: pullRequest && { number: pullRequest.number, url: pullRequest.url },
        state:
          pullRequest &&
          encodeState({
            branch: workspace.branch,
            headCommit: pullRequest.headCommit,
            state: pullRequest.state,
            mergeable: pullRequest.mergeable,
            review: pullRequest.review,
            failing: pullRequest.checks
              .filter((check) => check.state === "failure")
              .map((check) => check.name),
          }),
      });

    if (observed.status === "unavailable")
      return {
        changed: await save("unavailable", observed.message),
        rateLimited: observed.rateLimited,
      };

    if (observed.status === "unsupported")
      return { changed: await save("unsupported", observed.message), rateLimited: false };

    if (observed.status === "none")
      return { changed: await save("waiting", null), rateLimited: false };

    const { pullRequest, notes, repository: name } = observed;

    if (pullRequest.state === "merged" || pullRequest.state === "closed")
      return {
        changed: await save(
          "ended",
          pullRequest.state === "merged" ? "Merged" : "Closed",
          pullRequest,
        ),
        rateLimited: false,
      };

    let changed = await save("watching", null, pullRequest);
    const current = await database.pullRequestWatch(mission.id, workspace.repositoryId);

    if (!current) return { changed, rateLimited: false };
    const { events, silent } = pullRequestEvents(pullRequest, notes, current.startedAt);
    const handled = await database.handledPullRequestEvents(mission.id, pullRequest.url, [
      ...eventKeys(pullRequest, events),
      ...silent,
    ]);

    const fresh = unhandled(pullRequest, events, handled);
    const quiet = silent.filter((key) => !handled.has(key));

    if (!hasEvents(fresh) && quiet.length === 0) return { changed, rateLimited: false };
    const wakeUp = wakeUpOf(name, pullRequest, fresh);
    const outcome = await database.recordPullRequestEvents({
      missionId: mission.id,
      repositoryId: workspace.repositoryId,
      url: pullRequest.url,
      silent: quiet,
      wake: hasEvents(fresh)
        ? {
            keys: eventKeys(pullRequest, fresh),
            prompt: wakeUpPrompt(name, pullRequest, fresh),
            summary: pullRequestWakeUpSummary(wakeUp),
            wakeUp,
          }
        : null,
    });

    if (outcome === "woken") {
      changed = true;
      this.host.wake(mission.id);
    }

    return { changed, rateLimited: false };
  }

  async close(): Promise<void> {
    this.closed = true;
    clearTimeout(this.timer);
    this.controller.abort();
    await this.checking;
  }
}
