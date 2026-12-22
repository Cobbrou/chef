import type { PullRequest } from "@chef/domain";
import { Effect, Match, Schema } from "effect";

import { httpsUrl } from "../remote";
import { commandFailure, failureKind, graphql } from "./graphql";
import {
  allChecks,
  DeletedHeadFields,
  deletedHeadPullRequest,
  deletedHeadQuery,
  PullRequestNode,
  pullRequestFragment,
  pullRequestMetadata,
} from "./lookup";

const Author = Schema.NullOr(Schema.Struct({ login: Schema.String }));

const Review = Schema.Struct({
  id: Schema.String,
  state: Schema.String,
  body: Schema.String,
  url: Schema.NullOr(Schema.String),
  submittedAt: Schema.NullOr(Schema.String),
  viewerDidAuthor: Schema.Boolean,
  author: Author,
});

const ReviewComment = Schema.Struct({
  id: Schema.String,
  body: Schema.String,
  url: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  viewerDidAuthor: Schema.Boolean,
  author: Author,
});

const WatchedNode = Schema.Struct({
  ...PullRequestNode.fields,
  reviews: Schema.Struct({ nodes: Schema.Array(Review) }),
  reviewThreads: Schema.Struct({
    nodes: Schema.Array(
      Schema.Struct({
        isResolved: Schema.Boolean,
        path: Schema.String,
        comments: Schema.Struct({ nodes: Schema.Array(ReviewComment) }),
      }),
    ),
  }),
});

const WatchedPullRequests = Schema.fromJsonString(
  Schema.Struct({
    data: Schema.Struct({
      repository: Schema.Struct({
        nameWithOwner: Schema.String,
        ref: Schema.NullOr(
          Schema.Struct({
            open: Schema.Struct({ nodes: Schema.Array(WatchedNode) }),
            latest: Schema.Struct({ nodes: Schema.Array(WatchedNode) }),
          }),
        ),
      }),
    }),
  }),
);

const watchedFragment = `fragment watched on PullRequest {
  ...pullRequest
  reviews(last: 50) { nodes { id state body url submittedAt viewerDidAuthor author { login } } }
  reviewThreads(last: 50) { nodes { isResolved path comments(last: 20) { nodes { id body url createdAt viewerDidAuthor author { login } } } } }
}
${pullRequestFragment}`;

const watchQuery = `query($owner: String!, $name: String!, $ref: String!) {
  repository(owner: $owner, name: $name) {
    nameWithOwner
    ref(qualifiedName: $ref) {
      open: associatedPullRequests(states: [OPEN], first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ...watched } }
      latest: associatedPullRequests(first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ...watched } }
    }
  }
}
${watchedFragment}`;

const DeletedHeadWatchedNode = Schema.Struct({ ...WatchedNode.fields, ...DeletedHeadFields });

const deletedHeadWatchQuery = deletedHeadQuery("...watched", watchedFragment);

export interface ReviewNote {
  readonly key: string;
  readonly author: string | null;
  readonly body: string;
  readonly url: string | null;
  readonly path: string | null;
  readonly changesRequested: boolean;
  readonly createdAt: string;
}

export type WatchedPullRequest =
  | {
      readonly status: "found";
      readonly repository: string;
      readonly pullRequest: PullRequest;
      readonly notes: ReadonlyArray<ReviewNote>;
    }
  | { readonly status: "none" }
  | { readonly status: "unavailable"; readonly message: string; readonly rateLimited: boolean };

function reviewNotes(node: typeof WatchedNode.Type): ReviewNote[] {
  const reviews = node.reviews.nodes.flatMap((review): ReviewNote[] =>
    !review.viewerDidAuthor &&
    review.submittedAt !== null &&
    (review.state === "CHANGES_REQUESTED" || (review.state === "COMMENTED" && review.body.trim()))
      ? [
          {
            key: `review:${review.id}`,
            author: review.author?.login ?? null,
            body: review.body.trim(),
            url: httpsUrl(review.url),
            path: null,
            changesRequested: review.state === "CHANGES_REQUESTED",
            createdAt: review.submittedAt,
          },
        ]
      : [],
  );

  const comments = node.reviewThreads.nodes.flatMap((thread) =>
    thread.isResolved
      ? []
      : thread.comments.nodes.flatMap((comment): ReviewNote[] =>
          comment.viewerDidAuthor || !comment.body.trim()
            ? []
            : [
                {
                  key: `comment:${comment.id}`,
                  author: comment.author?.login ?? null,
                  body: comment.body.trim(),
                  url: httpsUrl(comment.url),
                  path: thread.path,
                  changesRequested: false,
                  createdAt: comment.createdAt,
                },
              ],
        ),
  );

  return [...reviews, ...comments];
}

const rateLimitPattern = /rate limit|HTTP 429|abuse detection/i;

export function isRateLimited(cause: unknown): boolean {
  const { output, errors } = commandFailure(cause);

  return (
    errors.some((error) => error.type === "RATE_LIMITED") ||
    rateLimitPattern.test(output.stderr ?? "") ||
    errors.some((error) => rateLimitPattern.test(error.message ?? ""))
  );
}

function unavailable(cause: unknown, hostname: string, repository: string): WatchedPullRequest {
  const failed = (message: string, rateLimited = false): WatchedPullRequest => ({
    status: "unavailable",
    message,
    rateLimited,
  });

  if (isRateLimited(cause))
    return failed("GitHub is rate-limiting Chef, so it checks less often for now.", true);

  return Match.value(failureKind(cause)).pipe(
    Match.when("missing-cli", () => failed("Install GitHub CLI (gh) to watch pull requests.")),
    Match.when("sign-in", () =>
      failed(`Sign in with gh auth login --hostname ${hostname} to watch pull requests.`),
    ),
    Match.when("not-found", () => failed(`GitHub can't find ${repository} with your gh sign-in.`)),
    Match.orElse(() =>
      failed(`Couldn't check pull requests on ${repository}. Chef tries again shortly.`),
    ),
  );
}

export function watchGitHub(head: {
  readonly hostname: string;
  readonly owner: string;
  readonly name: string;
  readonly ref: string;
}): Effect.Effect<WatchedPullRequest> {
  const repository = `${head.owner}/${head.name}`;

  return graphql(head.hostname, [
    `query=${watchQuery}`,
    `owner=${head.owner}`,
    `name=${head.name}`,
    `ref=${head.ref}`,
  ]).pipe(
    Effect.flatMap((stdout) => Schema.decodeUnknownEffect(WatchedPullRequests)(stdout)),
    Effect.flatMap(({ data }) =>
      (data.repository.ref
        ? Effect.succeed(data.repository.ref.open.nodes[0] ?? data.repository.ref.latest.nodes[0])
        : deletedHeadPullRequest(head.hostname, head, deletedHeadWatchQuery, DeletedHeadWatchedNode)
      ).pipe(Effect.map((found: typeof WatchedNode.Type | undefined) => ({ data, found }))),
    ),
    Effect.flatMap(({ data, found }) => {
      if (!found) return Effect.succeed<WatchedPullRequest>({ status: "none" });

      return allChecks(head.hostname, found).pipe(
        Effect.flatMap((checks) => pullRequestMetadata(found, checks)),
        Effect.map((pullRequest): WatchedPullRequest => ({
          status: "found",
          repository: found.baseRepository?.nameWithOwner ?? data.repository.nameWithOwner,
          pullRequest,
          notes: reviewNotes(found),
        })),
      );
    }),
    Effect.catch((cause) => Effect.succeed(unavailable(cause, head.hostname, repository))),
  );
}
