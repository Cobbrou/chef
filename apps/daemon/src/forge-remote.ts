import type { ForgeProvider } from "@chef/domain";
import { Option } from "effect";

export type ForgeRemote = { hostname: string; owner: string; name: string };

export type PullRequestForge = "github" | "gitlab";

export const httpsUrl = (url: string | null): string | null =>
  url && URL.canParse(url) && new URL(url).protocol === "https:" ? url : null;

export function parseForgeRemote(remote: string): Option.Option<ForgeRemote> {
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/)(.+)$/.exec(remote);
  const location = scp
    ? { hostname: scp[1] ?? "", path: scp[2] ?? "" }
    : URL.canParse(remote) && ["https:", "http:", "ssh:", "git:"].includes(new URL(remote).protocol)
      ? { hostname: new URL(remote).hostname, path: new URL(remote).pathname }
      : undefined;

  const segments = location?.path
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.git$/, "")
    .split("/");

  const name = segments?.at(-1);

  return location && segments && name && segments.length >= 2 && segments.every(Boolean)
    ? Option.some({
        hostname: location.hostname.toLowerCase(),
        owner: segments.slice(0, -1).join("/"),
        name,
      })
    : Option.none();
}

export const parseGitHubRemote = parseForgeRemote;

const knownHosts: Partial<Record<string, ForgeProvider>> = {
  "github.com": "github",
  "gitlab.com": "gitlab",
  "codeberg.org": "gitea",
  "gitea.com": "gitea",
};

export function forgeProviderForHost(
  hostname: string,
  glabHosts: ReadonlyArray<string> = [],
): ForgeProvider | null {
  const host = hostname.toLowerCase();
  const known = knownHosts[host];

  if (known) return known;
  if (glabHosts.some((item) => item.toLowerCase() === host)) return "gitlab";

  return host.split(".").slice(0, -1).includes("gitlab") ? "gitlab" : null;
}

export function pullRequestForge(
  hostname: string,
  provider: ForgeProvider | null,
): PullRequestForge | null {
  if (hostname === "github.com") return "github";
  const forge = provider ?? forgeProviderForHost(hostname);

  return forge === "github" || forge === "gitlab" ? forge : null;
}
