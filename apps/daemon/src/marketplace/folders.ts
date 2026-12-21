import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";

import { hasErrorCode } from "../shared/errors";

const ignored = new Set([".DS_Store", "__pycache__", "node_modules"]);

export async function filesIn(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep))
    .filter((parts) => !parts.some((part) => ignored.has(part)))
    .map((parts) => parts.join("/"))
    .sort();
}

export async function digestOf(directory: string): Promise<string> {
  const hash = createHash("sha256");

  for (const file of await filesIn(directory)) {
    const content = await readFile(join(directory, file));

    hash.update(`${file}\0${content.length}\0`).update(content);
  }

  return hash.digest("hex");
}

export async function replaceFolder(
  target: string,
  fill: (staging: string) => Promise<void>,
): Promise<void> {
  const staging = join(dirname(target), `.${basename(target)}.new`);
  const previous = join(dirname(target), `.${basename(target)}.old`);

  await mkdir(dirname(target), { recursive: true, mode: 0o700 });
  await rm(staging, { recursive: true, force: true });
  await rm(previous, { recursive: true, force: true });
  await mkdir(staging);

  try {
    await fill(staging);

    const replaced = await rename(target, previous).then(
      () => true,
      (cause: unknown) => {
        if (hasErrorCode(cause, "ENOENT")) return false;
        throw cause;
      },
    );

    await rename(staging, target).catch(async (cause: unknown) => {
      if (replaced) await rename(previous, target);

      throw cause;
    });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  await rm(previous, { recursive: true, force: true });
}

export const copyFolder = (from: string, to: string) => cp(from, to, { recursive: true });
