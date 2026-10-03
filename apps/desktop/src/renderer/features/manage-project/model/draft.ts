import type { ForgeProvider } from "@chef/domain";
import type { RepositorySource } from "@chef/protocol";

/** A repository picked in the drawer, not yet saved to the Project. */
export interface RepositoryDraft {
  /** Identity used to avoid picking the same repository twice. */
  key: string;
  label: string;
  source: RepositorySource;
  provider: ForgeProvider | null;
  avatarUrl: string | null;
}

/**
 * Normalizes HTTPS, SSH and scp-like remotes to `host/owner/name` so a forge listing
 * matches the `origin` of a Repository already in the Project.
 */
export function remoteKey(url: string): string {
  return url
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/^[^@/]+@/, "")
    .replace(/^([^/:]+):(?!\d+\/)/, "$1/")
    .replace(/\.git\/?$/i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}
