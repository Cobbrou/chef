import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const version = process.argv[2]?.replace(/^v/, "");

// SAFETY: the app and its daemon carry the same version, or the app replaces its own daemon on every launch. Pre-release versions are refused because the updater publishes and follows them on a separate channel.
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`Expected a release version like 1.2.3 or v1.2.3, got ${process.argv[2]}.`);
  process.exit(1);
}

for (const workspace of ["apps/desktop", "apps/daemon"]) {
  const file = path.resolve(import.meta.dirname, "..", workspace, "package.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));

  manifest.version = version;
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

console.log(`Stamped Chef ${version}`);
