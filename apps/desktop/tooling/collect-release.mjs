import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { dump, load } from "js-yaml";

const [artifactsDir, releaseDir] = process.argv.slice(2);

if (!artifactsDir || !releaseDir)
  throw new Error(
    "Usage: node tooling/collect-release.mjs <artifacts directory> <release directory>",
  );

const macFeed = "latest-mac.yml";
const macFeeds = [];
const collected = new Set();

await mkdir(releaseDir, { recursive: true });

for (const build of await readdir(artifactsDir, { withFileTypes: true })) {
  if (!build.isDirectory()) continue;

  for (const name of await readdir(path.join(artifactsDir, build.name))) {
    const file = path.join(artifactsDir, build.name, name);

    if (name === macFeed) {
      macFeeds.push(load(await readFile(file, "utf8")));

      continue;
    }

    if (collected.has(name)) throw new Error(`Two builds produced ${name}.`);
    collected.add(name);
    await copyFile(file, path.join(releaseDir, name));
  }
}

// SAFETY: each macOS build writes a `latest-mac.yml` naming only its own processor's files, and both carry that one name. The updater picks its files out of a single feed, so the two are published as one or half the Macs never see the release.
if (macFeeds.length > 0) {
  const [first, ...others] = macFeeds;
  const stray = others.find((feed) => feed.version !== first.version);

  if (stray)
    throw new Error(`macOS feeds disagree on the version: ${first.version} and ${stray.version}.`);

  await writeFile(
    path.join(releaseDir, macFeed),
    dump({ ...first, files: macFeeds.flatMap((feed) => feed.files) }, { lineWidth: -1 }),
  );

  collected.add(macFeed);
}

if (collected.size === 0) throw new Error(`No build artifacts in ${artifactsDir}.`);

for (const name of [...collected].sort()) console.log(name);
