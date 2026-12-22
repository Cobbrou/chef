import type {
  ForgeCommit,
  ForgeItemFile,
  ForgeItemTarget,
  ForgeLinkedItem,
  ForgeRepositoryChoices,
  ForgeRepositoryTarget,
  ForgeReviewer,
  PullRequestReview,
} from "@chef/domain";
import { Effect, Match, Option, Schema } from "effect";

import type { ForgeAdapter, ItemContent } from "../adapter";
import { httpsUrl } from "../remote";
import { glabApi, glabJson } from "./glab";
import { actOnGitlabItem, gitlabFailure, itemPath, openGitlabMergeRequest } from "./item-actions";
import {
  CurrentUser,
  Item,
  gitlabForgeItems,
  itemLabels,
  itemRepository,
  itemState,
  searchGitlabItems,
} from "./items";
import { MergeRequest, Project, projectPath, pullRequestFrom } from "./merge-requests";
import { Discussions, LabelEvents, MilestoneEvents, StateEvents, timelineFrom } from "./timeline";

const Person = Schema.Struct({ username: Schema.String });

const Access = Schema.optional(Schema.NullOr(Schema.Struct({ access_level: Schema.Int })));

const AccessibleProject = Schema.Struct({
  ...Project.fields,
  permissions: Schema.optional(
    Schema.NullOr(Schema.Struct({ project_access: Access, group_access: Access })),
  ),
});

const ContentFields = {
  iid: Schema.Int,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  web_url: Schema.String,
  state: Schema.String,
  author: Schema.NullOr(Person),
  created_at: Schema.String,
  updated_at: Schema.String,
  labels: Schema.optional(Schema.Array(Schema.String)),
  assignees: Schema.optional(Schema.NullOr(Schema.Array(Person))),
  milestone: Schema.optional(Schema.NullOr(Schema.Struct({ title: Schema.String }))),
  user_notes_count: Schema.optional(Schema.Int),
  upvotes: Schema.optional(Schema.Int),
  discussion_locked: Schema.optional(Schema.NullOr(Schema.Boolean)),
};

const Issue = Schema.Struct(ContentFields);

const MergeRequestContent = Schema.Struct({
  ...MergeRequest.fields,
  ...ContentFields,
  reviewers: Schema.optional(Schema.NullOr(Schema.Array(Person))),
  source_project_id: Schema.optional(Schema.NullOr(Schema.Int)),
});

const Reviewers = Schema.Array(Schema.Struct({ user: Person, state: Schema.String }));

const Approvals = Schema.Struct({
  approvals_required: Schema.optional(Schema.NullOr(Schema.Int)),
  approved_by: Schema.optional(Schema.Array(Schema.Struct({ user: Person }))),
});

const Commit = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  author_name: Schema.NullOr(Schema.String),
  created_at: Schema.String,
  web_url: Schema.optional(Schema.NullOr(Schema.String)),
});

const Diff = Schema.Struct({
  old_path: Schema.String,
  new_path: Schema.String,
  new_file: Schema.Boolean,
  renamed_file: Schema.Boolean,
  deleted_file: Schema.Boolean,
  diff: Schema.optional(Schema.NullOr(Schema.String)),
  collapsed: Schema.optional(Schema.NullOr(Schema.Boolean)),
  too_large: Schema.optional(Schema.NullOr(Schema.Boolean)),
});

const Comparison = Schema.Struct({
  commits: Schema.Array(Commit),
  diffs: Schema.Array(Diff),
});

const NamedList = Schema.Array(Schema.Struct({ name: Schema.String }));

const writeAccess = 30;
const fileLimit = 300;
const pageSize = 100;

const commitFrom = (commit: typeof Commit.Type): ForgeCommit => ({
  sha: commit.id,
  title: commit.title,
  author: commit.author_name,
  createdAt: commit.created_at,
  url: httpsUrl(commit.web_url ?? null),
});

function accessLevel({ permissions }: typeof AccessibleProject.Type): number {
  return Math.max(
    permissions?.project_access?.access_level ?? 0,
    permissions?.group_access?.access_level ?? 0,
  );
}

const isItem = Schema.decodeUnknownOption(Item);

function linkedItems(
  target: ForgeItemTarget,
): Effect.Effect<ReadonlyArray<ForgeLinkedItem>, never> {
  const kind = target.kind === "pull-request" ? "issue" : "pull-request";

  return glabJson(
    Schema.Array(Schema.Unknown),
    target.hostname,
    `${itemPath(target)}/${kind === "issue" ? "closes_issues" : "closed_by"}?per_page=100`,
  ).pipe(
    Effect.map((items) =>
      items.flatMap((value) =>
        Option.match(isItem(value), {
          onNone: () => [],
          onSome: (item) => {
            const repository = itemRepository(item);
            const url = httpsUrl(item.web_url);

            if (!repository || !url) return [];

            return [
              {
                provider: target.provider,
                hostname: target.hostname,
                repository,
                kind,
                number: item.iid,
                title: item.title,
                state: itemState(item.state),
                draft: item.draft ?? item.work_in_progress ?? false,
                url,
              } satisfies ForgeLinkedItem,
            ];
          },
        }),
      ),
    ),
    Effect.orElseSucceed(() => []),
  );
}

function coloredLabels(target: ForgeItemTarget) {
  const collection = target.kind === "pull-request" ? "merge_requests" : "issues";

  return glabJson(
    Schema.Array(Item),
    target.hostname,
    `${projectPath(target.repository)}/${collection}?iids%5B%5D=${target.number}&state=all&with_labels_details=true`,
  ).pipe(
    Effect.map((items) =>
      itemLabels(items.find((item) => item.iid === target.number)?.labels ?? []),
    ),
    Effect.orElseSucceed(() => []),
  );
}

function timelineSources(target: ForgeItemTarget) {
  const path = itemPath(target);
  const page = `per_page=${pageSize}`;
  const { hostname } = target;

  return {
    discussions: glabJson(Discussions, hostname, `${path}/discussions?${page}`, { paginate: true }),
    labelEvents: glabJson(LabelEvents, hostname, `${path}/resource_label_events?${page}`, {
      paginate: true,
    }).pipe(Effect.orElseSucceed(() => [])),
    stateEvents: glabJson(StateEvents, hostname, `${path}/resource_state_events?${page}`, {
      paginate: true,
    }).pipe(Effect.orElseSucceed(() => [])),
    milestoneEvents: glabJson(
      MilestoneEvents,
      hostname,
      `${path}/resource_milestone_events?${page}`,
      { paginate: true },
    ).pipe(Effect.orElseSucceed(() => [])),
  };
}

function sharedSources(target: ForgeItemTarget) {
  return {
    viewer: glabJson(CurrentUser, target.hostname, "user"),
    linked: linkedItems(target),
    colors: coloredLabels(target),
    ...timelineSources(target),
  };
}

type Shared = {
  [Key in keyof ReturnType<typeof sharedSources>]: Effect.Success<
    ReturnType<typeof sharedSources>[Key]
  >;
};

function contentFrom(
  target: ForgeItemTarget,
  node: typeof Issue.Type,
  project: typeof AccessibleProject.Type,
  shared: Shared,
  headCommit: string | null,
  reviewers: ReadonlyArray<string>,
): Omit<ItemContent, "pullRequest"> {
  const author = node.author?.username ?? null;
  const assignees = (node.assignees ?? []).map(({ username }) => username);
  const canWrite = accessLevel(project) >= writeAccess;
  const colors = new Map(shared.colors.map((label) => [label.name, label.color]));
  const { timeline, timelineTruncated } = timelineFrom(
    {
      discussions: shared.discussions,
      labels: shared.labelEvents,
      states: shared.stateEvents,
      milestones: shared.milestoneEvents,
    },
    headCommit,
  );

  const speakers = shared.discussions.flatMap(({ notes }) =>
    notes.flatMap((note) => (note.system || !note.author ? [] : [note.author.username])),
  );

  return {
    provider: target.provider,
    hostname: target.hostname,
    repository: target.repository,
    kind: target.kind,
    number: node.iid,
    state: itemState(node.state),
    title: node.title,
    body: node.description ?? "",
    url: httpsUrl(node.web_url) ?? "",
    author,
    role: null,
    reactions: node.upvotes ?? 0,
    createdAt: node.created_at,
    updatedAt: node.updated_at,
    labels: (node.labels ?? []).map((name) => ({ name, color: colors.get(name) ?? "808080" })),
    assignees,
    milestone: node.milestone?.title ?? null,
    participants: [
      ...new Set([...(author ? [author] : []), ...assignees, ...reviewers, ...speakers]),
    ],
    linked: shared.linked,
    comments: node.user_notes_count ?? 0,
    timeline,
    timelineTruncated,
    viewer: {
      name: shared.viewer.username,
      canWrite,
      canEdit: canWrite || author === shared.viewer.username,
      canComment: canWrite || !node.discussion_locked,
    },
  };
}

const loadProject = ({ hostname, repository }: ForgeRepositoryTarget) =>
  glabJson(AccessibleProject, hostname, projectPath(repository));

function issueContent(target: ForgeItemTarget): Effect.Effect<ItemContent, unknown> {
  return Effect.all(
    {
      ...sharedSources(target),
      node: glabJson(Issue, target.hostname, itemPath(target)),
      project: loadProject(target),
    },
    { concurrency: 6 },
  ).pipe(
    Effect.map(({ node, project, ...shared }) => ({
      ...contentFrom(target, node, project, shared, null, []),
      pullRequest: null,
    })),
  );
}

const reviewerState = (state: string): ForgeReviewer["state"] =>
  Match.value(state).pipe(
    Match.withReturnType<ForgeReviewer["state"]>(),
    Match.when("approved", () => "approved"),
    Match.when("requested_changes", () => "changes-requested"),
    Match.when("reviewed", () => "commented"),
    Match.orElse(() => "waiting"),
  );

function reviewersFrom(
  requested: typeof Reviewers.Type,
  approvers: ReadonlyArray<string>,
): ReadonlyArray<ForgeReviewer> {
  const states = new Map(
    requested.map(({ user, state }) => [user.username, reviewerState(state)] as const),
  );

  for (const approver of approvers) states.set(approver, "approved");

  return [...states].map(([name, state]) => ({ name, state }));
}

function reviewFrom(
  review: PullRequestReview,
  reviewers: ReadonlyArray<ForgeReviewer>,
): PullRequestReview {
  if (reviewers.some(({ state }) => state === "changes-requested")) return "changes-requested";
  if (review) return review;

  return reviewers.some(({ state }) => state === "approved") ? "approved" : null;
}

function loadMergeRequest(target: ForgeItemTarget) {
  return Effect.gen(function* () {
    const [project, node] = yield* Effect.all(
      [loadProject(target), glabJson(MergeRequestContent, target.hostname, itemPath(target))],
      { concurrency: "unbounded" },
    );

    const forked = node.source_project_id !== node.target_project_id;
    const [pullRequest, headRepository] = yield* Effect.all(
      [
        pullRequestFrom(target.hostname, node, project),
        !forked
          ? Effect.succeed(project.path_with_namespace)
          : node.source_project_id
            ? glabJson(Project, target.hostname, `projects/${node.source_project_id}`).pipe(
                Effect.map((source) => source.path_with_namespace),
                Effect.orElseSucceed(() => null),
              )
            : Effect.succeed(null),
      ],
      { concurrency: "unbounded" },
    );

    return { project, node, pullRequest, headRepository };
  });
}

function mergeRequestContent(target: ForgeItemTarget): Effect.Effect<ItemContent, unknown> {
  const path = itemPath(target);

  return Effect.all(
    {
      ...sharedSources(target),
      loaded: loadMergeRequest(target),
      newestFirst: glabJson(
        Schema.Array(Commit),
        target.hostname,
        `${path}/commits?per_page=${pageSize}`,
        { paginate: true },
      ),
      requested: glabJson(Reviewers, target.hostname, `${path}/reviewers`).pipe(
        Effect.orElseSucceed(() => null),
      ),
      approvals: glabJson(Approvals, target.hostname, `${path}/approvals`).pipe(
        Effect.orElseSucceed(() => null),
      ),
    },
    { concurrency: 6 },
  ).pipe(
    Effect.map(({ loaded, newestFirst, requested, approvals, ...shared }) => {
      const { project, node, pullRequest, headRepository } = loaded;
      const approvers = (approvals?.approved_by ?? []).map(({ user }) => user.username);
      const reviewers = reviewersFrom(
        requested ?? (node.reviewers ?? []).map((user) => ({ user, state: "unreviewed" })),
        approvers,
      );

      const pipeline = node.head_pipeline;

      return {
        ...contentFrom(
          target,
          node,
          project,
          shared,
          node.sha,
          reviewers.map(({ name }) => name),
        ),
        pullRequest: {
          ...pullRequest,
          review: reviewFrom(pullRequest.review, reviewers),
          headRepository,
          commits: newestFirst.map(commitFrom).toReversed(),
          commitCount: newestFirst.length,
          reviewers,
          approvals: approvals && {
            given: approvers.length,
            required: approvals.approvals_required ?? null,
          },
          pipeline: pipeline
            ? { id: String(pipeline.id), url: httpsUrl(pipeline.web_url ?? null) }
            : null,
        },
      };
    }),
  );
}

function changedLines(diff: string) {
  const lines = diff.split("\n");
  const hunks = lines.slice(
    Math.max(
      0,
      lines.findIndex((line) => line.startsWith("@@")),
    ),
  );

  return {
    additions: hunks.filter((line) => line.startsWith("+")).length,
    deletions: hunks.filter((line) => line.startsWith("-")).length,
  };
}

function fileFrom(file: typeof Diff.Type): ForgeItemFile {
  const diff = file.collapsed || file.too_large ? "" : (file.diff ?? "");

  return {
    path: file.new_path,
    originalPath: file.renamed_file ? file.old_path : null,
    status: file.new_file
      ? "added"
      : file.deleted_file
        ? "deleted"
        : file.renamed_file
          ? "renamed"
          : "modified",
    ...changedLines(diff),
    patch: diff || null,
  };
}

function mergeRequestFiles(target: ForgeItemTarget) {
  return Effect.gen(function* () {
    if (target.kind === "issue") return { files: [], truncated: false };
    const diffs: Array<typeof Diff.Type> = [];

    for (let page = 1; diffs.length <= fileLimit; page++) {
      const next = yield* glabJson(
        Schema.Array(Diff),
        target.hostname,
        `${itemPath(target)}/diffs?per_page=${pageSize}&page=${page}`,
      );

      diffs.push(...next);

      if (next.length < pageSize) break;
    }

    return {
      files: diffs.slice(0, fileLimit).map(fileFrom),
      truncated: diffs.length > fileLimit,
    };
  });
}

const logLines = 40;
const logBytes = 8 * 1024;
const terminalSequence = new RegExp(String.raw`\u001b\[[0-9;?]*[A-Za-z]`, "g");
const sectionMarker = /section_(?:start|end):\d+:[\w.-]+(?:\[[^\]]*\])?/g;
const runnerTimestamp = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z \d{2}[OE][+ ]?/;

function logTail(trace: string): string | null {
  const lines = trace
    .replace(terminalSequence, "")
    .replace(sectionMarker, "")
    .split("\n")
    .map((line) =>
      (line.split("\r").findLast((part) => part.trim()) ?? "")
        .replace(runnerTimestamp, "")
        .trimEnd(),
    );

  const text = lines
    .slice(0, lines.findLastIndex(Boolean) + 1)
    .slice(-logLines)
    .join("\n");

  return (
    Buffer.from(text)
      .subarray(-logBytes)
      .toString("utf8")
      .replace(/^\uFFFD+/, "") || null
  );
}

function jobLog(target: ForgeItemTarget, url: string): Effect.Effect<string | null, unknown> {
  const valid = httpsUrl(url);
  const page = valid ? new URL(valid) : null;
  const [, path, job] = /^\/(.+)\/-\/jobs\/(\d+)\/?$/.exec(page?.pathname ?? "") ?? [];

  if (page?.hostname.toLowerCase() !== target.hostname || !path || !job)
    return Effect.succeed(null);

  const repository = `/${path}`.toLowerCase().endsWith(`/${target.repository.toLowerCase()}`)
    ? target.repository
    : decodeURIComponent(path);

  return glabApi(target.hostname, `${projectPath(repository)}/jobs/${job}/trace`).pipe(
    Effect.map(logTail),
  );
}

const Members = Schema.Array(
  Schema.Struct({ username: Schema.String, state: Schema.optional(Schema.String) }),
);

const Templates = Schema.Array(Schema.Struct({ key: Schema.String, name: Schema.String }));

function defaultTemplate(repository: ForgeRepositoryTarget): Effect.Effect<string | null> {
  const path = `${projectPath(repository.repository)}/templates/merge_requests`;

  return Effect.gen(function* () {
    const templates = yield* glabJson(Templates, repository.hostname, `${path}?per_page=100`);
    const template = templates.find(({ name }) => name.toLowerCase() === "default");

    if (!template) return null;

    const { content } = yield* glabJson(
      Schema.Struct({ content: Schema.String }),
      repository.hostname,
      `${path}/${encodeURIComponent(template.key)}`,
    );

    return content;
  }).pipe(Effect.orElseSucceed(() => null));
}

function repositoryChoices(
  repository: ForgeRepositoryTarget,
): Effect.Effect<ForgeRepositoryChoices, unknown> {
  const path = projectPath(repository.repository);

  const list = <A, I>(schema: Schema.Codec<ReadonlyArray<A>, I>, endpoint: string) =>
    glabJson(schema, repository.hostname, `${path}/${endpoint}`).pipe(
      Effect.orElseSucceed((): ReadonlyArray<A> => []),
    );

  return Effect.all(
    {
      project: loadProject(repository),
      branches: list(NamedList, "repository/branches?per_page=100"),
      labels: list(
        Schema.Array(Schema.Struct({ name: Schema.String, color: Schema.String })),
        "labels?per_page=100",
      ),
      members: list(Members, "members/all?per_page=100"),
      milestones: list(
        Schema.Array(Schema.Struct({ title: Schema.String })),
        "milestones?state=active&include_ancestors=true&per_page=100",
      ),
      template: defaultTemplate(repository),
    },
    { concurrency: "unbounded" },
  ).pipe(
    Effect.map(({ project, branches, labels, members, milestones, template }) => {
      const defaultBranch = project.default_branch ?? null;

      return {
        defaultBranch,
        branches: [
          ...new Set([
            ...(defaultBranch ? [defaultBranch] : []),
            ...branches.map(({ name }) => name),
          ]),
        ],
        labels: itemLabels(labels),
        people: [
          ...new Set(
            members
              .filter(({ state }) => state === undefined || state === "active")
              .map(({ username }) => username),
          ),
        ],
        milestones: [...new Set(milestones.map(({ title }) => title))],
        template,
      };
    }),
  );
}

function compareBranches(repository: ForgeRepositoryTarget, base: string, head: string) {
  return glabJson(
    Comparison,
    repository.hostname,
    `${projectPath(repository.repository)}/repository/compare?from=${encodeURIComponent(base)}&to=${encodeURIComponent(head)}`,
  ).pipe(
    Effect.map(({ commits, diffs }) => {
      const files = diffs.map(fileFrom);

      return {
        commits: commits.map(commitFrom),
        commitCount: commits.length,
        files: files.length,
        additions: files.reduce((total, file) => total + file.additions, 0),
        deletions: files.reduce((total, file) => total + file.deletions, 0),
      };
    }),
  );
}

export const gitlabAdapter: ForgeAdapter = {
  list: gitlabForgeItems,
  search: searchGitlabItems,
  item: (target) => (target.kind === "issue" ? issueContent(target) : mergeRequestContent(target)),
  files: mergeRequestFiles,
  checkLog: jobLog,
  act: actOnGitlabItem,
  choices: repositoryChoices,
  compare: compareBranches,
  open: openGitlabMergeRequest,
  failure: gitlabFailure,
};
