import { readdir } from "node:fs/promises";

import { hasErrorCode } from "../shared/errors";

export async function marketplaceEntries(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch((cause: unknown) => {
    if (hasErrorCode(cause, "ENOENT")) return [];
    throw cause;
  });

  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}
