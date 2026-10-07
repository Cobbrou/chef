import type { ForgeProvider } from "@chef/domain";
import type { RepositorySource } from "@chef/protocol";

export interface RepositoryDraft {
  key: string;
  label: string;
  source: RepositorySource;
  provider: ForgeProvider | null;
  avatarUrl: string | null;
}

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
