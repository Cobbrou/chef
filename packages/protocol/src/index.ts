import {
  ForgeProvider,
  ForgeRepository,
  LocalTool,
  Machine,
  Project,
  ProjectId,
  ProjectName,
} from "@chef/domain";
import { Schema } from "effect";

export const Snapshot = Schema.Struct({
  machine: Machine,
  projects: Schema.Array(Project),
  lastProjectId: Schema.NullOr(ProjectId),
});

export type Snapshot = typeof Snapshot.Type;

export const RepositorySource = Schema.Union(
  Schema.Struct({ type: Schema.Literal("local"), path: Schema.NonEmptyString }),
  Schema.Struct({
    type: Schema.Literal("clone"),
    provider: Schema.Literal("git", "github", "gitlab"),
    url: Schema.NonEmptyString,
    parentPath: Schema.NonEmptyString,
    directoryName: Schema.String.pipe(Schema.pattern(/^[^/\\\0]+$/), Schema.minLength(1)),
  }),
);

export type RepositorySource = typeof RepositorySource.Type;

export const SnapshotCommand = Schema.Union(
  Schema.Struct({ type: Schema.Literal("snapshot") }),
  Schema.Struct({
    type: Schema.Literal("rename-project"),
    projectId: ProjectId,
    name: ProjectName,
  }),
  Schema.Struct({
    type: Schema.Literal("attach-repository"),
    projectId: ProjectId,
    source: RepositorySource,
  }),
  Schema.Struct({ type: Schema.Literal("select-project"), projectId: Schema.NullOr(ProjectId) }),
);

export type SnapshotCommand = typeof SnapshotCommand.Type;

export const CreateProjectCommand = Schema.Struct({
  type: Schema.Literal("create-project"),
  name: ProjectName,
  source: Schema.NullOr(RepositorySource),
});

export type CreateProjectCommand = typeof CreateProjectCommand.Type;

export const ForgeQuery = Schema.Struct({
  provider: ForgeProvider,
  hostname: Schema.String.pipe(Schema.pattern(/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/)),
  page: Schema.Int.pipe(Schema.greaterThanOrEqualTo(1)),
});

export type ForgeQuery = typeof ForgeQuery.Type;

export const ForgePage = Schema.Struct({
  account: Schema.String,
  repositories: Schema.Array(ForgeRepository),
  nextPage: Schema.NullOr(Schema.Int),
});

export type ForgePage = typeof ForgePage.Type;

export const Command = Schema.Union(
  SnapshotCommand,
  CreateProjectCommand,
  Schema.Struct({ type: Schema.Literal("tools") }),
  Schema.Struct({ type: Schema.Literal("forge-repositories"), query: ForgeQuery }),
);

export type Command = typeof Command.Type;

export const Request = Schema.Struct({ id: Schema.String, command: Command });

export type Request = typeof Request.Type;

export const RequestField = Schema.Literal("name", "path", "url", "parentPath", "directoryName");

export type RequestField = typeof RequestField.Type;

export const Response = Schema.Union(
  Schema.Struct({ id: Schema.String, type: Schema.Literal("snapshot"), snapshot: Snapshot }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("project-created"),
    snapshot: Snapshot,
    projectId: ProjectId,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("tools"),
    tools: Schema.Array(LocalTool),
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("forge-repositories"), page: ForgePage }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("error"),
    message: Schema.String,
    field: Schema.optional(RequestField),
  }),
  Schema.Struct({ type: Schema.Literal("snapshot-changed"), snapshot: Snapshot }),
);

export type Response = typeof Response.Type;

export type Reply = Exclude<Response, { type: "snapshot-changed" }>;

export const decodeRequest = Schema.decodeUnknownSync(Request);
export const decodeResponse = Schema.decodeUnknownSync(Response);
export const decodeCommand = Schema.decodeUnknownSync(Command);
