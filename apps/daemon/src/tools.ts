import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ForgeRepository, type LocalTool } from "@chef/domain";
import type { ForgePage, ForgeQuery } from "@chef/protocol";
import { Schema } from "effect";

export const execute = promisify(execFile);
export class ToolError extends Error {}

export async function listTools(): Promise<ReadonlyArray<LocalTool>> {
  const tools = [
    { id: "git", category: "git" }, { id: "gh", category: "forge" }, { id: "glab", category: "forge" },
    { id: "codex", category: "harness" }, { id: "claude", category: "harness" }, { id: "opencode", category: "harness" },
  ] as const;
  return Promise.all(tools.map(async (tool): Promise<LocalTool> => {
    try {
      const { stdout } = await execute(tool.id, ["--version"], { timeout: 5000, maxBuffer: 64 * 1024, encoding: "utf8" });
      return { ...tool, status: "installed", version: stdout.trim().split("\n")[0] ?? null };
    } catch (error) {
      const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
      return { ...tool, status: missing ? "missing" : "error", version: null };
    }
  }));
}

const GitHubRepository = Schema.Struct({
  name: Schema.String, full_name: Schema.String, html_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String, avatar_url: Schema.NullOr(Schema.String) }),
});
const GitLabRepository = Schema.Struct({
  name: Schema.String, path_with_namespace: Schema.String, web_url: Schema.String,
  namespace: Schema.Struct({ full_path: Schema.String, avatar_url: Schema.NullOr(Schema.String) }),
});

async function forgeApi(provider: "github" | "gitlab", hostname: string, endpoint: string, timeout = 25000): Promise<unknown> {
  const cli = provider === "github" ? "gh" : "glab";
  try {
    const { stdout } = await execute(cli, ["api", "--hostname", hostname, "--method", "GET", endpoint], {
      encoding: "utf8", timeout, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: "1", GLAB_CHECK_UPDATE: "false" },
    });
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new ToolError(`${cli} n’est pas installé. Consultez les Réglages ou utilisez une URL Git.`);
    }
    throw new ToolError(`Impossible de consulter ${hostname}. Vérifiez votre connexion et l’authentification avec ${cli} auth login.`);
  }
}

function githubRepository(value: unknown): ForgeRepository {
  const repository = Schema.decodeUnknownSync(GitHubRepository)(value);
  return { name: repository.name, fullName: repository.full_name, url: repository.html_url, owner: repository.owner.login, avatarUrl: repository.owner.avatar_url };
}

function gitlabRepository(value: unknown, hostname: string): ForgeRepository {
  const repository = Schema.decodeUnknownSync(GitLabRepository)(value);
  const avatar = repository.namespace.avatar_url;
  return { name: repository.name, fullName: repository.path_with_namespace, url: repository.web_url,
    owner: repository.namespace.full_path, avatarUrl: avatar ? new URL(avatar, `https://${hostname}`).href : null };
}

export async function listForgeRepositories(query: ForgeQuery): Promise<ForgePage> {
  const { provider, hostname, page } = query;
  const endpoint = provider === "github"
    ? `user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=50&page=${page}`
    : `projects?membership=true&simple=true&order_by=last_activity_at&per_page=50&page=${page}`;
  const [user, data] = await Promise.all([forgeApi(provider, hostname, "user"), forgeApi(provider, hostname, endpoint)]);
  const account = provider === "github"
    ? Schema.decodeUnknownSync(Schema.Struct({ login: Schema.String }))(user).login
    : Schema.decodeUnknownSync(Schema.Struct({ username: Schema.String }))(user).username;
  const rows = Schema.decodeUnknownSync(Schema.Array(Schema.Unknown))(data);
  const repositories = rows.map((row) => provider === "github" ? githubRepository(row) : gitlabRepository(row, hostname));
  return { account, repositories, nextPage: rows.length === 50 ? page + 1 : null };
}

export async function repositoryFromForge(provider: "github" | "gitlab", url: URL): Promise<ForgeRepository> {
  const fullName = url.pathname.replace(/^\//, "").replace(/\.git\/?$/, "").replace(/\/$/, "");
  const endpoint = provider === "github" ? `repos/${fullName}` : `projects/${encodeURIComponent(fullName)}`;
  const data = await forgeApi(provider, url.hostname, endpoint, 1500);
  return provider === "github" ? githubRepository(data) : gitlabRepository(data, url.hostname);
}
