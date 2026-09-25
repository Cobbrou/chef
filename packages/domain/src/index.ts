import { Schema } from "effect";

export const Machine = Schema.Struct({ id: Schema.String });

export type Machine = typeof Machine.Type;

export const ProjectId = Schema.UUID;
export const ProjectName = Schema.String.pipe(Schema.pattern(/\S/));
export const ForgeProvider = Schema.Literal("github", "gitlab");

export type ForgeProvider = typeof ForgeProvider.Type;

export const Repository = Schema.Struct({
  id: Schema.UUID,
  name: Schema.String,
  repositoryPath: Schema.String,
  remoteUrl: Schema.NullOr(Schema.String),
  provider: Schema.NullOr(ForgeProvider),
  owner: Schema.NullOr(Schema.String),
  avatarUrl: Schema.NullOr(Schema.String),
});

export type Repository = typeof Repository.Type;

export const RepositoryLocation = Repository.pipe(
  Schema.omit("id"),
  Schema.extend(Schema.Struct({ gitDirectory: Schema.String })),
);

export type RepositoryLocation = typeof RepositoryLocation.Type;

export const Project = Schema.Struct({
  id: ProjectId,
  name: Schema.String,
  repositories: Schema.Array(Repository),
});

export type Project = typeof Project.Type;

export const LocalTool = Schema.Struct({
  id: Schema.Literal("git", "gh", "glab", "codex", "claude", "opencode"),
  category: Schema.Literal("git", "forge", "harness"),
  status: Schema.Literal("installed", "missing", "error"),
  version: Schema.NullOr(Schema.String),
});

export type LocalTool = typeof LocalTool.Type;

export const ForgeRepository = Schema.Struct({
  fullName: Schema.String,
  name: Schema.String,
  url: Schema.String,
  owner: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
});

export type ForgeRepository = typeof ForgeRepository.Type;
