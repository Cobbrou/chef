import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Arch, build, Platform } from "electron-builder";

import { appId } from "./identity.mjs";

const desktopDir = fileURLToPath(new URL("../", import.meta.url));
const packageDir = path.join(desktopDir, "out", `Chef-${process.platform}-${process.arch}`);
const appDir = process.platform === "darwin" ? path.join(packageDir, "Chef.app") : packageDir;

const resourcesDir =
  process.platform === "darwin"
    ? path.join(appDir, "Contents", "Resources")
    : path.join(appDir, "resources");

const node = path.join(resourcesDir, "node", process.platform === "win32" ? "node.exe" : "node");

const [nodeVersion, linksSystemLibraries] = JSON.parse(
  execFileSync(
    node,
    [
      "-p",
      "JSON.stringify([process.versions.node, Object.entries(process.config.variables).some(([name, value]) => name.startsWith('node_shared') && (value === true || value === 'true'))])",
    ],
    { encoding: "utf8" },
  ),
);

// SAFETY: the packaged Node is copied from the machine that packages. A distribution's Node loads its libraries from that system and starts nowhere else, and Pi refuses a Node older than 22.19.
if (linksSystemLibraries)
  throw new Error(
    `Node ${nodeVersion} at ${process.execPath} links against this system's libraries, so the build would only start here. Package with an official Node from nodejs.org.`,
  );

const [major, minor] = nodeVersion.split(".").map(Number);

if (major < 22 || (major === 22 && minor < 19))
  throw new Error(`Chef ships Node 22.19 or newer; this package holds Node ${nodeVersion}.`);

if (!existsSync(path.join(path.dirname(node), "LICENSE")))
  throw new Error(
    `The Node at ${process.execPath} came without its license, which Chef has to ship.`,
  );

const feedUrl = process.env.CHEF_UPDATE_URL;

if (!feedUrl) console.warn("CHEF_UPDATE_URL is not set: this build never finds an update.");

const artifacts = await build({
  targets: Platform.current().createTarget(null, Arch[process.arch]),
  prepackaged: appDir,
  publish: "never",
  config: {
    appId,
    productName: "Chef",
    // SAFETY: electron-builder names the update cache and the Linux launcher after this workspace's manifest; the packaged app is called "chef".
    extraMetadata: { name: "chef" },
    artifactName: "Chef-${version}-${os}-${arch}.${ext}",
    directories: { output: path.join(desktopDir, "release") },
    electronVersion: createRequire(path.join(desktopDir, "package.json"))("electron/package.json")
      .version,
    publish: feedUrl ? { provider: "generic", url: feedUrl } : null,
    linux: {
      target: "AppImage",
      executableName: "Chef",
      category: "Development",
      icon: path.join(desktopDir, "assets", "chef.png"),
      // SAFETY: this workspace's manifest names the development app's windows; the packaged app's belong to "chef".
      desktop: { entry: { StartupWMClass: "chef" } },
    },
    // SAFETY: Chef has no Apple Developer ID yet; a null identity keeps electron-builder from picking up whatever certificate the build machine holds.
    mac: {
      target: ["dmg", "zip"],
      identity: null,
      category: "public.app-category.developer-tools",
    },
    win: { target: "nsis", icon: path.join(desktopDir, "assets", "chef.ico") },
  },
});

for (const artifact of artifacts) console.log(`Built ${artifact}`);
