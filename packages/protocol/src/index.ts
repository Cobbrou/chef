import { Machine, Project, ProjectId } from "@chef/domain";
import { Schema } from "effect";

export const Snapshot = Schema.Struct({
  machine: Machine,
  projects: Schema.Array(Project),
  lastProjectId: Schema.NullOr(ProjectId),
});
export type Snapshot = typeof Snapshot.Type;

export const Command = Schema.Union(
  Schema.Struct({ type: Schema.Literal("snapshot") }),
  Schema.Struct({ type: Schema.Literal("import-project"), path: Schema.NonEmptyString }),
  Schema.Struct({ type: Schema.Literal("select-project"), projectId: Schema.NullOr(ProjectId) }),
);
export type Command = typeof Command.Type;
export const Request = Schema.Struct({ id: Schema.String, command: Command });
export type Request = typeof Request.Type;

export const Response = Schema.Union(
  Schema.Struct({ id: Schema.String, type: Schema.Literal("snapshot"), snapshot: Snapshot }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("error"), message: Schema.String }),
  Schema.Struct({ type: Schema.Literal("snapshot-changed"), snapshot: Snapshot }),
);
export type Response = typeof Response.Type;

export const decodeRequest = Schema.decodeUnknownSync(Request);
export const decodeResponse = Schema.decodeUnknownSync(Response);
export const decodeCommand = Schema.decodeUnknownSync(Command);
