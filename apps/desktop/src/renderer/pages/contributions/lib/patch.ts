import type { ForgeItemFile } from "@chef/domain";
import { getSingularPatch, type FileDiffMetadata } from "@pierre/diffs";
import { Option } from "effect";

export type PatchLine = {
  kind: "context" | "added" | "removed";
  oldNumber: number;
  newNumber: number;
  text: string;
};

type PatchSource = Pick<ForgeItemFile, "path" | "originalPath" | "status">;

const kinds: Partial<Record<string, PatchLine["kind"]>> = {
  " ": "context",
  "+": "added",
  "-": "removed",
};

export function patchLines(patch: string): ReadonlyArray<PatchLine> {
  const lines: PatchLine[] = [];
  let oldNumber = 0;
  let newNumber = 0;

  for (const text of patch.split("\n")) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);

    if (header) {
      oldNumber = Number(header[1]);
      newNumber = Number(header[2]);

      continue;
    }

    const kind = kinds[text.charAt(0)];

    if (!kind) continue;
    lines.push({ kind, oldNumber, newNumber, text });

    if (kind !== "added") oldNumber++;
    if (kind !== "removed") newNumber++;
  }

  return lines;
}

export function findPatchLine(
  lines: ReadonlyArray<PatchLine>,
  side: "old" | "new",
  number: number,
): PatchLine | undefined {
  return lines.find((line) =>
    side === "old"
      ? line.kind !== "added" && line.oldNumber === number
      : line.kind !== "removed" && line.newNumber === number,
  );
}

function fileHeader({ path, originalPath, status }: PatchSource): string {
  const before = originalPath ?? path;

  return [
    `diff --git a/${before} b/${path}`,
    ...(status === "added" ? ["new file mode 100644"] : []),
    ...(status === "deleted" ? ["deleted file mode 100644"] : []),
    ...(status === "renamed"
      ? ["similarity index 90%", `rename from ${before}`, `rename to ${path}`]
      : []),
    status === "added" ? "--- /dev/null" : `--- a/${before}`,
    status === "deleted" ? "+++ /dev/null" : `+++ b/${path}`,
  ].join("\n");
}

export function parseFilePatch(file: PatchSource, hunks: string): FileDiffMetadata | undefined {
  return Option.getOrUndefined(
    Option.liftThrowable(getSingularPatch)(`${fileHeader(file)}\n${hunks}\n`),
  );
}

export function patchExcerpt(hunk: string, count: number): string | undefined {
  const lines = patchLines(hunk).slice(-count);
  const [first] = lines;

  if (!first) return undefined;
  const oldCount = lines.filter((line) => line.kind !== "added").length;
  const newCount = lines.filter((line) => line.kind !== "removed").length;

  return [
    `@@ -${first.oldNumber},${oldCount} +${first.newNumber},${newCount} @@`,
    ...lines.map((line) => line.text),
  ].join("\n");
}
