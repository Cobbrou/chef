import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { ForgeRepository, type LocalTool } from "@chef/domain";
import type { ForgePage, ForgeQuery } from "@chef/protocol";
import { Effect, type ParseResult, Schema } from "effect";

import { attempt, hasErrorCode, isSystemError, runPromise } from "./errors";

export const execute = promisify(execFile);

export class ToolError extends Error {}

export function listTools(): Promise<ReadonlyArray<LocalTool>> {
  const tools = [
    { id: "git", category: "git" },
    { id: "gh", category: "forge" },
    { id: "glab", category: "forge" },
    { id: "codex", category: "harness" },
    { id: "claude", category: "harness" },
    { id: "opencode", category: "harness" },
  ] as const;

  return runPromise(
    Effect.forEach(
      tools,
      (tool) =>
        attempt(() =>
          execute(tool.id, ["--version"], {
            timeout: 5000,
            maxBuffer: 64 * 1024,
            encoding: "utf8",
          }),
        ).pipe(
          Effect.match({
            onSuccess: ({ stdout }): LocalTool => ({
              ...tool,
              status: "installed",
              version: stdout.trim().split("\n")[0] ?? null,
            }),
            onFailure: (cause): LocalTool => ({
              ...tool,
              status: hasErrorCode(cause, "ENOENT") ? "missing" : "error",
              version: null,
            }),
          }),
        ),
      { concurrency: "unbounded" },
    ),
  );
}

const GitHubRepository = Schema.Struct({
  name: Schema.String,
  full_name: Schema.String,
  html_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String, avatar_url: Schema.NullOr(Schema.String) }),
});

type GitHubRepository = typeof GitHubRepository.Type;

const GitLabRepository = Schema.Struct({
  name: Schema.String,
  path_with_namespace: Schema.String,
  web_url: Schema.String,
  namespace: Schema.Struct({ full_path: Schema.String, avatar_url: Schema.NullOr(Schema.String) }),
});

type GitLabRepository = typeof GitLabRepository.Type;

function forgeApi<A, I>(
  schema: Schema.Schema<A, I>,
  provider: "github" | "gitlab",
  hostname: string,
  endpoint: string,
  timeout = 25000,
): Effect.Effect<A, ToolError | ParseResult.ParseError> {
  const cli = provider === "github" ? "gh" : "glab";

  return Effect.tryPromise({
    try: async () => {
      const { stdout } = await execute(
        cli,
        ["api", "--hostname", hostname, "--method", "GET", endpoint],
        {
          encoding: "utf8",
          timeout,
          maxBuffer: 8 * 1024 * 1024,
          env: { ...process.env, GH_PROMPT_DISABLED: "1", GLAB_CHECK_UPDATE: "false" },
        },
      );

      return JSON.parse(stdout);
    },
    catch: (cause) =>
      new ToolError(
        hasErrorCode(cause, "ENOENT")
          ? `${cli} isn't installed. Check Settings or use a Git URL.`
          : provider === "github" && isSystemError(cause) && cause.code === 4
            ? `Sign in with gh auth login to browse your repositories on ${hostname}.`
            : `Couldn't reach ${hostname}. Check your connection and authenticate with ${cli} auth login.`,
      ),
  }).pipe(Effect.flatMap(Schema.decodeUnknown(schema)));
}

function githubRepository(repository: GitHubRepository): ForgeRepository {
  return {
    name: repository.name,
    fullName: repository.full_name,
    url: repository.html_url,
    owner: repository.owner.login,
    avatarUrl: repository.owner.avatar_url,
  };
}

function gitlabRepository(repository: GitLabRepository, hostname: string): ForgeRepository {
  const avatar = repository.namespace.avatar_url;

  return {
    name: repository.name,
    fullName: repository.path_with_namespace,
    url: repository.web_url,
    owner: repository.namespace.full_path,
    avatarUrl: avatar ? new URL(avatar, `https://${hostname}`).href : null,
  };
}

export function listForgeRepositories(query: ForgeQuery): Promise<ForgePage> {
  const { provider, hostname, page } = query;
  const listing =
    provider === "github"
      ? Effect.all(
          [
            forgeApi(Schema.Struct({ login: Schema.String }), provider, hostname, "user"),
            forgeApi(
              Schema.Array(GitHubRepository),
              provider,
              hostname,
              `user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=100&page=${page}`,
            ),
          ],
          { concurrency: "unbounded" },
        ).pipe(
          Effect.map(([user, rows]) => ({
            account: user.login,
            repositories: rows.map(githubRepository),
          })),
        )
      : Effect.all(
          [
            forgeApi(Schema.Struct({ username: Schema.String }), provider, hostname, "user"),
            forgeApi(
              Schema.Array(GitLabRepository),
              provider,
              hostname,
              `projects?membership=true&simple=true&order_by=last_activity_at&per_page=100&page=${page}`,
            ),
          ],
          { concurrency: "unbounded" },
        ).pipe(
          Effect.map(([user, rows]) => ({
            account: user.username,
            repositories: rows.map((row) => gitlabRepository(row, hostname)),
          })),
        );

  return runPromise(
    listing.pipe(
      Effect.map(({ account, repositories }) => ({
        account,
        repositories,
        nextPage: repositories.length === 100 ? page + 1 : null,
      })),
    ),
  );
}

export function repositoryFromForge(
  provider: "github" | "gitlab",
  url: URL,
): Promise<ForgeRepository> {
  const fullName = url.pathname
    .replace(/^\//, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/$/, "");

  return runPromise(
    provider === "github"
      ? forgeApi(GitHubRepository, provider, url.hostname, `repos/${fullName}`, 1500).pipe(
          Effect.map(githubRepository),
        )
      : forgeApi(
          GitLabRepository,
          provider,
          url.hostname,
          `projects/${encodeURIComponent(fullName)}`,
          1500,
        ).pipe(Effect.map((repository) => gitlabRepository(repository, url.hostname))),
  );
}
