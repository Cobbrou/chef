import { Machine, Project } from "@chef/domain";
import { Schema } from "effect";

export const Snapshot = Schema.Struct({
  machine: Machine,
  projects: Schema.Array(Project),
});
export type Snapshot = typeof Snapshot.Type;

export const Request = Schema.Struct({
  id: Schema.String,
  type: Schema.Literal("snapshot"),
});
export type Request = typeof Request.Type;

export const Response = Schema.Union(
  Schema.Struct({ id: Schema.String, type: Schema.Literal("snapshot"), snapshot: Snapshot }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("error"), message: Schema.String }),
);
export type Response = typeof Response.Type;

export const decodeRequest = Schema.decodeUnknownSync(Request);
export const decodeResponse = Schema.decodeUnknownSync(Response);
