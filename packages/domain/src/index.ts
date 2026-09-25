import { Schema } from "effect";

export const Machine = Schema.Struct({ id: Schema.String });
export type Machine = typeof Machine.Type;

export const ProjectId = Schema.UUID;
export const Project = Schema.Struct({
  id: ProjectId,
  name: Schema.String,
  repositoryPath: Schema.String,
});
export type Project = typeof Project.Type;
