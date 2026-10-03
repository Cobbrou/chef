import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { promisify } from "node:util";

import {
  ForgeHostname,
  ForgeRepository,
  type ForgeProvider,
  type ForgeSignIn,
  type ForgeStatus,
  type LocalTool,
} from "@chef/domain";
import type { ForgePage, ForgeQuery } from "@chef/protocol";
import { Effect, Option, type ParseResult, Schema } from "effect";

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

const isHostname = Schema.is(ForgeHostname);

const CliOutput = Schema.Struct({ stdout: Schema.String, stderr: Schema.String });

const cliOutput = Schema.decodeUnknownOption(CliOutput);

type AuthStatus =
  | { type: "missing" }
  | { type: "unavailable" }
  | { type: "output"; stdout: string; stderr: string };

const timedOut = Schema.is(Schema.Struct({ killed: Schema.Literal(true) }));

/**
 * Runs an `auth status` command. glab exits non-zero when any host fails to
 * authenticate but still reports every host, so a failure's output is kept.
 */
function authStatus(
  cli: "gh" | "glab",
  args: ReadonlyArray<string>,
  timeout: number,
): Effect.Effect<AuthStatus> {
  return attempt(() =>
    execute(cli, args, {
      encoding: "utf8",
      timeout,
      maxBuffer: 1024 * 1024,
      // Without --all, older glab checks only the host of the working directory's remote.
      cwd: tmpdir(),
      env: { ...process.env, GH_PROMPT_DISABLED: "1", GLAB_CHECK_UPDATE: "false", NO_COLOR: "1" },
    }),
  ).pipe(
    Effect.map(({ stdout, stderr }): AuthStatus => ({ type: "output", stdout, stderr })),
    Effect.catchAll((cause) =>
      Effect.succeed<AuthStatus>(
        hasErrorCode(cause, "ENOENT")
          ? { type: "missing" }
          : timedOut(cause)
            ? { type: "unavailable" }
            : Option.match(cliOutput(cause), {
                onNone: () => ({ type: "unavailable" }),
                onSome: (output) => ({ type: "output", ...output }),
              }),
      ),
    ),
  );
}

const GitHubAuthStatus = Schema.parseJson(
  Schema.Struct({
    hosts: Schema.Record({
      key: Schema.String,
      value: Schema.Array(
        Schema.Struct({
          state: Schema.String,
          active: Schema.Boolean,
          login: Schema.optional(Schema.String),
        }),
      ),
    }),
  }),
);

/** Reads `gh auth status --json hosts`, keeping the active account of each host. */
function githubSignIns(stdout: string): Option.Option<ReadonlyArray<ForgeSignIn>> {
  return Schema.decodeUnknownOption(GitHubAuthStatus)(stdout).pipe(
    Option.map(({ hosts }) =>
      Object.entries(hosts).flatMap(([host, accounts]): ReadonlyArray<ForgeSignIn> => {
        const hostname = host.toLowerCase();
        const account = accounts.find((item) => item.active) ?? accounts[0];

        return account && isHostname(hostname)
          ? [{ hostname, login: account.state === "success" ? (account.login ?? null) : null }]
          : [];
      }),
    ),
  );
}

const ansiEscape = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

/**
 * Reads the text of `glab auth status`, which has no JSON output yet
 * (https://gitlab.com/gitlab-org/cli/-/work_items/8576): each host is
 * an unindented line followed by indented details, including
 * `Logged in to <host> as <user> (<source>)` on success. glab always lists
 * gitlab.com, so hosts without a stored token are skipped. Output naming no
 * host and not saying none is configured is unreadable.
 */
function gitlabSignIns(output: string): Option.Option<ReadonlyArray<ForgeSignIn>> {
  const text = output.replace(ansiEscape, "");
  const hosts: Array<{ hostname: string; login: string | null; token: boolean }> = [];
  let current: (typeof hosts)[number] | undefined;

  for (const line of text.split("\n")) {
    if (!/^\s/.test(line)) {
      const hostname = line.trim().toLowerCase();
      current = isHostname(hostname) ? { hostname, login: null, token: true } : undefined;

      if (current) hosts.push(current);
    } else if (current) {
      const login = / Logged in to (\S+) as (\S+) \(/.exec(line);

      if (login?.[1] === current.hostname) current.login = login[2] ?? null;
      if (line.includes("No token found")) current.token = false;
    }
  }

  if (hosts.length === 0 && !text.includes("no GitLab instances have been authenticated"))
    return Option.none();

  return Option.some(
    hosts.filter((host) => host.token).map(({ hostname, login }) => ({ hostname, login })),
  );
}

function forgeStatusFrom(
  provider: ForgeProvider,
  status: AuthStatus,
  read: (output: { stdout: string; stderr: string }) => Option.Option<ReadonlyArray<ForgeSignIn>>,
): ForgeStatus {
  if (status.type !== "output") return { provider, cli: status.type, signIns: [] };

  return Option.match(read(status), {
    onNone: () => ({ provider, cli: "unavailable", signIns: [] }),
    onSome: (signIns) => ({ provider, cli: "installed", signIns }),
  });
}

/** Whether a forge's CLI is installed and which hosts it is signed in to. */
export function forgeStatus(provider: ForgeProvider): Promise<ForgeStatus> {
  if (provider === "github")
    return runPromise(
      authStatus("gh", ["auth", "status", "--json", "hosts"], 15000).pipe(
        Effect.map((status) =>
          forgeStatusFrom(provider, status, ({ stdout }) => githubSignIns(stdout)),
        ),
      ),
    );

  // glab checks hosts one after another, up to 30 s each.
  const glabStatus = (args: ReadonlyArray<string>) => authStatus("glab", args, 45000);

  return runPromise(
    glabStatus(["auth", "status", "--all"]).pipe(
      // Older glab has no --all and checks every host by default.
      Effect.flatMap((status) =>
        status.type === "output" && status.stderr.includes("unknown flag: --all")
          ? glabStatus(["auth", "status"])
          : Effect.succeed(status),
      ),
      Effect.map((status) =>
        forgeStatusFrom(provider, status, ({ stdout, stderr }) =>
          gitlabSignIns(`${stdout}\n${stderr}`),
        ),
      ),
    ),
  );
}
