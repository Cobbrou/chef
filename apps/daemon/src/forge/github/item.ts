import type {
  ForgeCommit,
  ForgeEventKind,
  ForgeItemFile,
  ForgeItemTarget,
  ForgeLabel,
  ForgeLinkedItem,
  ForgeRepositoryChoices,
  ForgeRepositoryTarget,
  ForgeReviewer,
  ForgeReviewVerdict,
  ForgeTimelineEntry,
} from "@chef/domain";
import { Effect, Match, Schema } from "effect";

import { RepositoryError } from "../../projects/repositories";
import type { ForgeAdapter, ItemContent } from "../adapter";
import { ansiEscape } from "../cli-tools";
import { httpsUrl } from "../remote";
import { graphql } from "./graphql";
import { actOnGithubItem, openGithubPullRequest } from "./item-actions";
import { Author, githubItems, itemStates, Labels, searchGithubItems } from "./items";
import {
  allChecks,
  DefaultBranch,
  PullRequestNode,
  pullRequestFragment,
  pullRequestMetadata,
} from "./lookup";
import { githubFailure, repositoryPath, restJson, restText } from "./rest";

const Count = Schema.Struct({ totalCount: Schema.Int });

const Named = Schema.NullOr(
  Schema.Struct({
    login: Schema.optional(Schema.String),
    combinedSlug: Schema.optional(Schema.String),
  }),
);

const People = Schema.Struct({
  nodes: Schema.Array(Schema.NullOr(Schema.Struct({ login: Schema.String }))),
});

const Commit = Schema.Struct({
  oid: Schema.String,
  abbreviatedOid: Schema.String,
  messageHeadline: Schema.String,
  committedDate: Schema.String,
  url: Schema.String,
  author: Schema.NullOr(Schema.Struct({ name: Schema.NullOr(Schema.String), user: Author })),
});

const entryFields = { id: Schema.String, createdAt: Schema.String };

const eventFields = { ...entryFields, actor: Author };

const Label = Schema.Struct({ name: Schema.String, color: Schema.String });

const TimelineItem = Schema.Union([
  Schema.Struct({
    __typename: Schema.Literal("IssueComment"),
    ...entryFields,
    author: Author,
    authorAssociation: Schema.String,
    body: Schema.String,
    reactions: Count,
  }),
  Schema.Struct({
    __typename: Schema.Literal("PullRequestReview"),
    ...entryFields,
    submittedAt: Schema.NullOr(Schema.String),
    author: Author,
    state: Schema.String,
    body: Schema.String,
  }),
  Schema.Struct({ __typename: Schema.Literal("PullRequestCommit"), commit: Commit }),
  Schema.Struct({ __typename: Schema.Literal("LabeledEvent"), ...eventFields, label: Label }),
  Schema.Struct({ __typename: Schema.Literal("UnlabeledEvent"), ...eventFields, label: Label }),
  Schema.Struct({ __typename: Schema.Literal("AssignedEvent"), ...eventFields, assignee: Named }),
  Schema.Struct({ __typename: Schema.Literal("UnassignedEvent"), ...eventFields, assignee: Named }),
  Schema.Struct({
    __typename: Schema.Literal("ReviewRequestedEvent"),
    ...eventFields,
    requestedReviewer: Named,
  }),
  Schema.Struct({ __typename: Schema.Literal("ClosedEvent"), ...eventFields }),
  Schema.Struct({ __typename: Schema.Literal("ReopenedEvent"), ...eventFields }),
  Schema.Struct({ __typename: Schema.Literal("ReadyForReviewEvent"), ...eventFields }),
  Schema.Struct({ __typename: Schema.Literal("ConvertToDraftEvent"), ...eventFields }),
  Schema.Struct({
    __typename: Schema.Literal("MergedEvent"),
    ...eventFields,
    mergeRefName: Schema.String,
  }),
  Schema.Struct({
    __typename: Schema.Literal("HeadRefForcePushedEvent"),
    ...eventFields,
    afterCommit: Schema.NullOr(Schema.Struct({ abbreviatedOid: Schema.String })),
  }),
  Schema.Struct({
    __typename: Schema.Literal("RenamedTitleEvent"),
    ...eventFields,
    currentTitle: Schema.String,
  }),
  Schema.Struct({
    __typename: Schema.Literal("MilestonedEvent"),
    ...eventFields,
    milestoneTitle: Schema.String,
  }),
  Schema.Struct({
    __typename: Schema.Literal("CrossReferencedEvent"),
    ...eventFields,
    source: Schema.Struct({
      number: Schema.Int,
      title: Schema.String,
      repository: Schema.Struct({ nameWithOwner: Schema.String }),
    }),
  }),
]);

type TimelineItem = typeof TimelineItem.Type;

const Timeline = Schema.Struct({
  pageInfo: Schema.Struct({ hasPreviousPage: Schema.Boolean }),
  nodes: Schema.Array(Schema.NullOr(TimelineItem)),
});

const ReviewThread = Schema.Struct({
  id: Schema.String,
  path: Schema.String,
  line: Schema.NullOr(Schema.Int),
  originalLine: Schema.NullOr(Schema.Int),
  diffSide: Schema.String,
  subjectType: Schema.String,
  isOutdated: Schema.Boolean,
  isResolved: Schema.Boolean,
  viewerCanResolve: Schema.Boolean,
  viewerCanUnresolve: Schema.Boolean,
  hunk: Schema.Struct({ nodes: Schema.Array(Schema.Struct({ diffHunk: Schema.String })) }),
  comments: Schema.Struct({
    nodes: Schema.Array(
      Schema.Struct({
        ...entryFields,
        state: Schema.String,
        author: Author,
        body: Schema.String,
      }),
    ),
  }),
});

const LinkedNode = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
  url: Schema.String,
  state: Schema.Literals(["OPEN", "CLOSED", "MERGED"]),
  isDraft: Schema.optional(Schema.Boolean),
  repository: Schema.Struct({ nameWithOwner: Schema.String }),
});

const Linked = Schema.NullOr(Schema.Struct({ nodes: Schema.Array(Schema.NullOr(LinkedNode)) }));

const Reviews = Schema.NullOr(
  Schema.Struct({
    nodes: Schema.Array(Schema.NullOr(Schema.Struct({ state: Schema.String, author: Author }))),
  }),
);

const SharedFields = {
  title: Schema.String,
  body: Schema.String,
  url: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  locked: Schema.Boolean,
  viewerCanUpdate: Schema.Boolean,
  author: Author,
  authorAssociation: Schema.String,
  reactions: Count,
  labels: Labels,
  assignees: People,
  milestone: Schema.NullOr(Schema.Struct({ title: Schema.String })),
  participants: People,
  comments: Count,
  timelineItems: Timeline,
};

type SharedItem = Schema.Struct.Type<typeof SharedFields>;

const IssueNode = Schema.Struct({
  ...SharedFields,
  state: Schema.Literals(["OPEN", "CLOSED"]),
  linked: Linked,
});

const PullRequestDetail = Schema.Struct({
  ...PullRequestNode.fields,
  ...SharedFields,
  linked: Linked,
  headRepository: Schema.NullOr(Schema.Struct({ nameWithOwner: Schema.String })),
  baseRef: Schema.NullOr(
    Schema.Struct({
      refUpdateRule: Schema.NullOr(
        Schema.Struct({ requiredApprovingReviewCount: Schema.NullOr(Schema.Int) }),
      ),
    }),
  ),
  history: Schema.Struct({
    totalCount: Schema.Int,
    nodes: Schema.Array(Schema.NullOr(Schema.Struct({ commit: Commit }))),
  }),
  reviewThreads: Schema.Struct({
    pageInfo: Schema.Struct({ hasPreviousPage: Schema.Boolean }),
    nodes: Schema.Array(Schema.NullOr(ReviewThread)),
  }),
  reviewRequests: Schema.NullOr(
    Schema.Struct({
      nodes: Schema.Array(Schema.NullOr(Schema.Struct({ requestedReviewer: Named }))),
    }),
  ),
  latestOpinionatedReviews: Reviews,
  latestReviews: Reviews,
});

const itemResponse = <A, I>(item: Schema.Codec<A, I>) =>
  Schema.fromJsonString(
    Schema.Struct({
      data: Schema.Struct({
        viewer: Schema.Struct({ login: Schema.String }),
        repository: Schema.Struct({
          nameWithOwner: Schema.String,
          viewerPermission: Schema.NullOr(Schema.String),
          isArchived: Schema.Boolean,
          item,
        }),
      }),
    }),
  );

const PullRequestResponse = itemResponse(PullRequestDetail);

const IssueResponse = itemResponse(IssueNode);

const event = "id createdAt actor { login }";

const people = "... on User { login } ... on Bot { login } ... on Mannequin { login }";

const commitFields =
  "oid abbreviatedOid messageHeadline committedDate url author { name user { login } }";

const linkedFields = "number title url state repository { nameWithOwner }";

const sharedTimelineTypes = [
  "ISSUE_COMMENT",
  "LABELED_EVENT",
  "UNLABELED_EVENT",
  "ASSIGNED_EVENT",
  "UNASSIGNED_EVENT",
  "CLOSED_EVENT",
  "REOPENED_EVENT",
  "RENAMED_TITLE_EVENT",
  "MILESTONED_EVENT",
  "CROSS_REFERENCED_EVENT",
];

const pullRequestTimelineTypes = [
  ...sharedTimelineTypes,
  "PULL_REQUEST_COMMIT",
  "PULL_REQUEST_REVIEW",
  "REVIEW_REQUESTED_EVENT",
  "MERGED_EVENT",
  "READY_FOR_REVIEW_EVENT",
  "CONVERT_TO_DRAFT_EVENT",
  "HEAD_REF_FORCE_PUSHED_EVENT",
];

const sharedTimelineFields = `__typename
      ... on IssueComment { id createdAt author { login } authorAssociation body reactions { totalCount } }
      ... on LabeledEvent { ${event} label { name color } }
      ... on UnlabeledEvent { ${event} label { name color } }
      ... on AssignedEvent { ${event} assignee { __typename ${people} ... on Organization { login } } }
      ... on UnassignedEvent { ${event} assignee { __typename ${people} ... on Organization { login } } }
      ... on ClosedEvent { ${event} }
      ... on ReopenedEvent { ${event} }
      ... on RenamedTitleEvent { ${event} currentTitle }
      ... on MilestonedEvent { ${event} milestoneTitle }
      ... on CrossReferencedEvent { ${event} source { __typename ... on PullRequest { number title repository { nameWithOwner } } ... on Issue { number title repository { nameWithOwner } } } }`;

const pullRequestTimelineFields = `${sharedTimelineFields}
      ... on PullRequestCommit { commit { ${commitFields} } }
      ... on PullRequestReview { id createdAt submittedAt author { login } state body }
      ... on ReviewRequestedEvent { ${event} requestedReviewer { __typename ${people} ... on Team { combinedSlug } } }
      ... on MergedEvent { ${event} mergeRefName }
      ... on ReadyForReviewEvent { ${event} }
      ... on ConvertToDraftEvent { ${event} }
      ... on HeadRefForcePushedEvent { ${event} afterCommit { abbreviatedOid } }`;

const sharedFields = (types: ReadonlyArray<string>, timeline: string) => `
    title body url state createdAt updatedAt locked viewerCanUpdate
    author { login } authorAssociation reactions { totalCount }
    labels(first: 100) { nodes { name color } }
    assignees(first: 100) { nodes { login } }
    milestone { title }
    participants(first: 50) { nodes { login } }
    comments { totalCount }
    timelineItems(last: 100, itemTypes: [${types.join(", ")}]) {
      pageInfo { hasPreviousPage }
      nodes { ${timeline} }
    }`;

const itemQuery = (field: string) => `query($owner: String!, $name: String!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    nameWithOwner viewerPermission isArchived
    item: ${field}
  }
}`;

const issueQuery = (number: number) =>
  itemQuery(`issue(number: ${number}) {${sharedFields(sharedTimelineTypes, sharedTimelineFields)}
    linked: closedByPullRequestsReferences(first: 20, includeClosedPrs: true) { nodes { ${linkedFields} isDraft } }
  }`);

const pullRequestQuery = (number: number) =>
  `${itemQuery(`pullRequest(number: ${number}) {
    ...pullRequest${sharedFields(pullRequestTimelineTypes, pullRequestTimelineFields)}
    linked: closingIssuesReferences(first: 20) { nodes { ${linkedFields} } }
    headRepository { nameWithOwner }
    baseRef { refUpdateRule { requiredApprovingReviewCount } }
    history: commits(last: 100) { totalCount nodes { commit { ${commitFields} } } }
    reviewThreads(last: 100) {
      pageInfo { hasPreviousPage }
      nodes {
        id path line originalLine diffSide subjectType isOutdated isResolved viewerCanResolve viewerCanUnresolve
        hunk: comments(first: 1) { nodes { diffHunk } }
        comments(first: 100) { nodes { id createdAt state author { login } body } }
      }
    }
    reviewRequests(first: 100) { nodes { requestedReviewer { __typename ${people} ... on Team { combinedSlug } } } }
    latestOpinionatedReviews(first: 100) { nodes { state author { login } } }
    latestReviews(first: 100) { nodes { state author { login } } }
  }`)}
${pullRequestFragment}`;

const roles: Partial<Record<string, string>> = {
  OWNER: "Owner",
  MEMBER: "Member",
  COLLABORATOR: "Collaborator",
  CONTRIBUTOR: "Contributor",
};

const verdicts: Partial<Record<string, ForgeReviewVerdict>> = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "changes-requested",
  COMMENTED: "commented",
  DISMISSED: "dismissed",
};

const namedLogin = (named: typeof Named.Type) => named?.login ?? named?.combinedSlug ?? null;

const logins = (list: typeof People.Type) =>
  list.nodes.flatMap((person) => (person ? [person.login] : []));

const commitAuthor = (commit: typeof Commit.Type) =>
  commit.author?.user?.login ?? commit.author?.name ?? null;

function eventEntry(
  item: { readonly id: string; readonly createdAt: string; readonly actor: typeof Author.Type },
  kind: ForgeEventKind,
  detail: string | null = null,
  label: ForgeLabel | null = null,
): ForgeTimelineEntry {
  return {
    type: "event",
    id: item.id,
    author: item.actor?.login ?? null,
    createdAt: item.createdAt,
    event: kind,
    detail,
    label,
  };
}

function timelineEntries(item: TimelineItem, repository: string): ForgeTimelineEntry[] {
  return Match.value(item).pipe(
    Match.withReturnType<ForgeTimelineEntry[]>(),
    Match.discriminatorsExhaustive("__typename")({
      IssueComment: (comment) => [
        {
          type: "comment",
          id: comment.id,
          author: comment.author?.login ?? null,
          createdAt: comment.createdAt,
          role: roles[comment.authorAssociation] ?? null,
          body: comment.body,
          reactions: comment.reactions.totalCount,
        },
      ],
      PullRequestReview: (review) => {
        const verdict = verdicts[review.state];

        if (!verdict || (verdict === "commented" && !review.body.trim())) return [];

        return [
          {
            type: "review",
            id: review.id,
            author: review.author?.login ?? null,
            createdAt: review.submittedAt ?? review.createdAt,
            verdict,
            body: review.body,
          },
        ];
      },
      PullRequestCommit: ({ commit }) => [
        {
          type: "event",
          id: commit.abbreviatedOid,
          author: commitAuthor(commit),
          createdAt: commit.committedDate,
          event: "committed",
          detail: commit.messageHeadline,
          label: null,
        },
      ],
      LabeledEvent: (labeled) => [eventEntry(labeled, "labeled", null, labeled.label)],
      UnlabeledEvent: (labeled) => [eventEntry(labeled, "unlabeled", null, labeled.label)],
      AssignedEvent: (assigned) => [
        eventEntry(assigned, "assigned", namedLogin(assigned.assignee)),
      ],
      UnassignedEvent: (assigned) => [
        eventEntry(assigned, "unassigned", namedLogin(assigned.assignee)),
      ],
      ReviewRequestedEvent: (requested) => {
        const reviewer = namedLogin(requested.requestedReviewer);

        return reviewer ? [eventEntry(requested, "review-requested", reviewer)] : [];
      },
      ClosedEvent: (changed) => [eventEntry(changed, "closed")],
      ReopenedEvent: (changed) => [eventEntry(changed, "reopened")],
      ReadyForReviewEvent: (changed) => [eventEntry(changed, "ready")],
      ConvertToDraftEvent: (changed) => [eventEntry(changed, "draft")],
      MergedEvent: (merged) => [eventEntry(merged, "merged", merged.mergeRefName)],
      HeadRefForcePushedEvent: (pushed) => [
        eventEntry(pushed, "force-pushed", pushed.afterCommit?.abbreviatedOid ?? null),
      ],
      RenamedTitleEvent: (renamed) => [eventEntry(renamed, "renamed", renamed.currentTitle)],
      MilestonedEvent: (milestoned) => [
        eventEntry(milestoned, "milestoned", milestoned.milestoneTitle),
      ],
      CrossReferencedEvent: (referenced) => {
        const { number, title, repository: from } = referenced.source;
        const prefix = from.nameWithOwner === repository ? "" : from.nameWithOwner;

        return [eventEntry(referenced, "referenced", `${prefix}#${number} ${title}`)];
      },
    }),
  );
}

function threadEntry(thread: typeof ReviewThread.Type): ForgeTimelineEntry[] {
  const comments = thread.comments.nodes.filter(({ state }) => state !== "PENDING");
  const [first] = comments;

  if (!first) return [];

  return [
    {
      type: "thread",
      id: thread.id,
      author: first.author?.login ?? null,
      createdAt: first.createdAt,
      path: thread.path,
      line: thread.subjectType === "FILE" ? null : (thread.line ?? thread.originalLine),
      side: thread.diffSide === "LEFT" ? "old" : "new",
      diff: thread.hunk.nodes[0]?.diffHunk || null,
      outdated: thread.isOutdated,
      resolved: thread.isResolved,
      resolvable: thread.isResolved ? thread.viewerCanUnresolve : thread.viewerCanResolve,
      comments: comments.map((comment) => ({
        id: comment.id,
        author: comment.author?.login ?? null,
        createdAt: comment.createdAt,
        body: comment.body,
      })),
    },
  ];
}

function timelineOf(
  items: ReadonlyArray<TimelineItem | null>,
  threads: ReadonlyArray<typeof ReviewThread.Type | null>,
  repository: string,
): ForgeTimelineEntry[] {
  const present = items.flatMap((item) => (item ? [item] : []));
  const mergedAt = present.find((item) => item.__typename === "MergedEvent")?.createdAt;

  return [
    ...present
      .filter(
        (item) =>
          item.__typename !== "ClosedEvent" || mergedAt === undefined || item.createdAt < mergedAt,
      )
      .flatMap((item) => timelineEntries(item, repository)),
    ...threads.flatMap((thread) => (thread ? threadEntry(thread) : [])),
  ].toSorted((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
}

function linkedItems(
  linked: typeof Linked.Type,
  kind: ForgeLinkedItem["kind"],
  hostname: string,
): ForgeLinkedItem[] {
  return (linked?.nodes ?? []).flatMap((node): ForgeLinkedItem[] => {
    const url = httpsUrl(node?.url ?? null);

    return node && url
      ? [
          {
            provider: "github",
            hostname,
            repository: node.repository.nameWithOwner,
            kind,
            number: node.number,
            title: node.title,
            state: itemStates[node.state],
            draft: node.isDraft ?? false,
            url,
          },
        ]
      : [];
  });
}

function commitFrom(commit: typeof Commit.Type): ForgeCommit {
  return {
    sha: commit.oid,
    title: commit.messageHeadline,
    author: commitAuthor(commit),
    createdAt: commit.committedDate,
    url: httpsUrl(commit.url),
  };
}

function reviewersOf(node: typeof PullRequestDetail.Type): ForgeReviewer[] {
  const reviewers = new Map<string, ForgeReviewer["state"]>();

  for (const request of node.reviewRequests?.nodes ?? []) {
    const name = namedLogin(request?.requestedReviewer ?? null);

    if (name) reviewers.set(name, "waiting");
  }

  for (const review of [
    ...(node.latestOpinionatedReviews?.nodes ?? []),
    ...(node.latestReviews?.nodes ?? []),
  ]) {
    const name = review?.author?.login;
    const verdict = verdicts[review?.state ?? ""];

    if (!name || !verdict || verdict === "dismissed") continue;
    if (name !== node.author?.login && !reviewers.has(name)) reviewers.set(name, verdict);
  }

  return [...reviewers].map(([name, state]) => ({ name, state }));
}

type Repository = typeof IssueResponse.Type.data.repository;

function sharedContent(
  target: ForgeItemTarget,
  viewer: string,
  repository: Omit<Repository, "item">,
  node: SharedItem,
) {
  const canWrite =
    !repository.isArchived &&
    ["WRITE", "MAINTAIN", "ADMIN"].includes(repository.viewerPermission ?? "");

  return {
    provider: target.provider,
    hostname: target.hostname,
    repository: repository.nameWithOwner,
    kind: target.kind,
    number: target.number,
    title: node.title,
    body: node.body,
    author: node.author?.login ?? null,
    role: roles[node.authorAssociation] ?? null,
    reactions: node.reactions.totalCount,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    labels: node.labels?.nodes ?? [],
    assignees: logins(node.assignees),
    milestone: node.milestone?.title ?? null,
    participants: logins(node.participants),
    comments: node.comments.totalCount,
    viewer: {
      name: viewer,
      canWrite,
      canEdit: node.viewerCanUpdate,
      canComment: !repository.isArchived && (!node.locked || canWrite),
    },
  };
}

const ownerAndName = (repository: string) => {
  const [owner = "", name = ""] = repository.split("/");

  return [`owner=${owner}`, `name=${name}`];
};

function issueContent(target: ForgeItemTarget): Effect.Effect<ItemContent, unknown> {
  return Effect.gen(function* () {
    const { data } = yield* graphql(target.hostname, [
      `query=${issueQuery(target.number)}`,
      ...ownerAndName(target.repository),
    ]).pipe(Effect.flatMap((stdout) => Schema.decodeUnknownEffect(IssueResponse)(stdout)));

    const { item: node, ...repository } = data.repository;
    const url = httpsUrl(node.url);

    if (!url)
      return yield* Effect.fail(
        new RepositoryError("GitHub returned an invalid issue link. Refresh to try again."),
      );

    return {
      ...sharedContent(target, data.viewer.login, repository, node),
      url,
      state: itemStates[node.state],
      linked: linkedItems(node.linked, "pull-request", target.hostname),
      timeline: timelineOf(node.timelineItems.nodes, [], repository.nameWithOwner),
      timelineTruncated: node.timelineItems.pageInfo.hasPreviousPage,
      pullRequest: null,
    };
  });
}

function pullRequestContent(target: ForgeItemTarget): Effect.Effect<ItemContent, unknown> {
  return Effect.gen(function* () {
    const { data } = yield* graphql(target.hostname, [
      `query=${pullRequestQuery(target.number)}`,
      ...ownerAndName(target.repository),
    ]).pipe(Effect.flatMap((stdout) => Schema.decodeUnknownEffect(PullRequestResponse)(stdout)));

    const { item: node, ...repository } = data.repository;
    const checks = yield* allChecks(target.hostname, node);
    const pullRequest = yield* pullRequestMetadata(node, checks);

    return {
      ...sharedContent(target, data.viewer.login, repository, node),
      url: pullRequest.url,
      state: itemStates[node.state],
      linked: linkedItems(node.linked, "issue", target.hostname),
      timeline: timelineOf(
        node.timelineItems.nodes,
        node.reviewThreads.nodes,
        repository.nameWithOwner,
      ),
      timelineTruncated:
        node.timelineItems.pageInfo.hasPreviousPage || node.reviewThreads.pageInfo.hasPreviousPage,
      pullRequest: {
        ...pullRequest,
        headRepository: node.headRepository?.nameWithOwner ?? null,
        commits: node.history.nodes.flatMap((entry) => (entry ? [commitFrom(entry.commit)] : [])),
        commitCount: node.history.totalCount,
        reviewers: reviewersOf(node),
        approvals: {
          given: (node.latestOpinionatedReviews?.nodes ?? []).filter(
            (review) => review?.state === "APPROVED",
          ).length,
          required: node.baseRef?.refUpdateRule?.requiredApprovingReviewCount ?? null,
        },
        pipeline: null,
      },
    };
  });
}

const PullRequestFiles = Schema.Array(
  Schema.Struct({
    filename: Schema.String,
    previous_filename: Schema.optional(Schema.String),
    status: Schema.String,
    additions: Schema.Int,
    deletions: Schema.Int,
    patch: Schema.optional(Schema.String),
  }),
);

const filesPerPage = 100;
const filePages = 3;

const fileStatuses: Partial<Record<string, ForgeItemFile["status"]>> = {
  added: "added",
  removed: "deleted",
  renamed: "renamed",
};

function itemFiles(target: ForgeItemTarget) {
  const endpoint = `${repositoryPath(target.repository)}/pulls/${target.number}/files`;
  const page = (size: number, number: number) =>
    restJson(
      PullRequestFiles,
      target.hostname,
      "GET",
      `${endpoint}?per_page=${size}&page=${number}`,
    );

  return Effect.gen(function* () {
    const found: Array<(typeof PullRequestFiles.Type)[number]> = [];
    let complete = false;

    for (let number = 1; !complete && number <= filePages; number += 1) {
      const files = yield* page(filesPerPage, number);

      found.push(...files);
      complete = files.length < filesPerPage;
    }

    const truncated = !complete && (yield* page(1, found.length + 1)).length > 0;

    return {
      truncated,
      files: found.map((file): ForgeItemFile => ({
        path: file.filename,
        originalPath: file.status === "renamed" ? (file.previous_filename ?? null) : null,
        status: fileStatuses[file.status] ?? "modified",
        additions: file.additions,
        deletions: file.deletions,
        patch: file.patch ?? null,
      })),
    };
  });
}

const logLinesBeforeError = 34;
const logLines = 40;
const logLineLimit = 1000;
const logByteLimit = 8 * 1024;

function logExcerpt(log: string): string {
  const lines = log
    .replace(/^\uFEFF/, "")
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z ?/, "").replace(ansiEscape, ""))
    .filter((line) => !line.startsWith("##[endgroup]"));

  const error = lines.findLastIndex((line) => line.startsWith("##[error]"));
  const start = Math.max(0, error < 0 ? lines.length - logLines : error - logLinesBeforeError);

  const excerpt = lines.slice(start, start + logLines).map((line) =>
    line
      .replace(/^##\[error\]/, "Error: ")
      .replace(/^##\[[a-z]+\]/, "")
      .slice(0, logLineLimit),
  );

  while (excerpt.length > 1 && Buffer.byteLength(excerpt.join("\n")) > logByteLimit)
    excerpt.shift();

  return excerpt.join("\n");
}

function checkLog(target: ForgeItemTarget, url: string): Effect.Effect<string | null, unknown> {
  const link = URL.canParse(url) ? new URL(url) : undefined;
  const [, repository = "", job = ""] =
    /^\/([^/]+\/[^/]+)\/actions\/runs\/\d+\/job\/(\d+)\/?$/.exec(link?.pathname ?? "") ?? [];

  if (
    !job ||
    link?.host.toLowerCase() !== target.hostname.toLowerCase() ||
    repository.toLowerCase() !== target.repository.toLowerCase()
  )
    return Effect.succeed(null);

  return restText(
    target.hostname,
    `${repositoryPath(target.repository)}/actions/jobs/${job}/logs`,
  ).pipe(Effect.map(logExcerpt));
}

const Choices = Schema.fromJsonString(
  Schema.Struct({
    data: Schema.Struct({
      repository: Schema.Struct({
        defaultBranchRef: DefaultBranch,
        refs: Schema.NullOr(
          Schema.Struct({ nodes: Schema.Array(Schema.Struct({ name: Schema.String })) }),
        ),
        labels: Labels,
        assignableUsers: People,
        milestones: Schema.NullOr(
          Schema.Struct({ nodes: Schema.Array(Schema.Struct({ title: Schema.String })) }),
        ),
        pullRequestTemplates: Schema.NullOr(
          Schema.Array(Schema.Struct({ body: Schema.NullOr(Schema.String) })),
        ),
      }),
    }),
  }),
);

const choicesQuery = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    refs(refPrefix: "refs/heads/", first: 100, orderBy: { field: TAG_COMMIT_DATE, direction: DESC }) { nodes { name } }
    labels(first: 100, orderBy: { field: NAME, direction: ASC }) { nodes { name color } }
    assignableUsers(first: 100) { nodes { login } }
    milestones(first: 100, states: [OPEN], orderBy: { field: DUE_DATE, direction: ASC }) { nodes { title } }
    pullRequestTemplates { body }
  }
}`;

function repositoryChoices(
  target: ForgeRepositoryTarget,
): Effect.Effect<ForgeRepositoryChoices, unknown> {
  return graphql(target.hostname, [
    `query=${choicesQuery}`,
    ...ownerAndName(target.repository),
  ]).pipe(
    Effect.flatMap((stdout) => Schema.decodeUnknownEffect(Choices)(stdout)),
    Effect.map(({ data: { repository } }) => {
      const defaultBranch = repository.defaultBranchRef?.name ?? null;

      return {
        defaultBranch,
        branches: [
          ...new Set([
            ...(defaultBranch === null ? [] : [defaultBranch]),
            ...(repository.refs?.nodes ?? []).map(({ name }) => name),
          ]),
        ].slice(0, 100),
        labels: repository.labels?.nodes ?? [],
        people: logins(repository.assignableUsers),
        milestones: (repository.milestones?.nodes ?? []).map(({ title }) => title),
        template: repository.pullRequestTemplates?.[0]?.body ?? null,
      };
    }),
  );
}

const RestCommitAuthor = Schema.NullOr(
  Schema.Struct({ name: Schema.optional(Schema.String), date: Schema.optional(Schema.String) }),
);

const Comparison = Schema.Struct({
  total_commits: Schema.Int,
  commits: Schema.Array(
    Schema.Struct({
      sha: Schema.String,
      html_url: Schema.String,
      commit: Schema.Struct({
        message: Schema.String,
        author: RestCommitAuthor,
        committer: RestCommitAuthor,
      }),
      author: Schema.NullOr(Schema.Struct({ login: Schema.optional(Schema.String) })),
    }),
  ),
  files: Schema.optional(
    Schema.Array(Schema.Struct({ additions: Schema.Int, deletions: Schema.Int })),
  ),
});

function compareBranches(target: ForgeRepositoryTarget, base: string, head: string) {
  return restJson(
    Comparison,
    target.hostname,
    "GET",
    `${repositoryPath(target.repository)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
  ).pipe(
    Effect.map(({ commits, files = [], total_commits }) => ({
      commits: commits.map(({ sha, html_url, commit, author }): ForgeCommit => ({
        sha,
        title: commit.message.split("\n")[0] ?? "",
        author: author?.login ?? commit.author?.name ?? null,
        createdAt: commit.committer?.date ?? commit.author?.date ?? "",
        url: httpsUrl(html_url),
      })),
      commitCount: total_commits,
      files: files.length,
      additions: files.reduce((total, file) => total + file.additions, 0),
      deletions: files.reduce((total, file) => total + file.deletions, 0),
    })),
  );
}

export const githubAdapter: ForgeAdapter = {
  list: githubItems,
  search: searchGithubItems,
  item: (target) => (target.kind === "issue" ? issueContent(target) : pullRequestContent(target)),
  files: itemFiles,
  checkLog,
  act: actOnGithubItem,
  choices: repositoryChoices,
  compare: compareBranches,
  open: openGithubPullRequest,
  failure: githubFailure,
};
