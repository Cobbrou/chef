import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { extractFile } from "@electron/asar";
import { expect, test } from "@playwright/test";

import { withDesktop, type DesktopFixture } from "./desktop-fixture";

// SAFETY: Chef installs its own updates as an AppImage on Linux and as an installer on Windows; only the AppImage is a single file a test can stand in for. An unpacked Chef told it is one takes the same path as a real one.
test.skip(process.platform !== "linux", "Self-installing updates are exercised as an AppImage");

const release = '#!/bin/sh\necho relaunched > "$(dirname "$0")/relaunched"\n';

async function withFeed(
  version: string,
  run: (feed: { url: string; stop(): Promise<void> }) => Promise<void>,
) {
  const file = `Chef-${version}-linux-x86_64.AppImage`;
  const sha512 = createHash("sha512").update(release).digest("base64");
  const server = createServer((request, response) => {
    if (request.url?.startsWith("/latest-linux.yml"))
      response.end(
        [
          `version: ${version}`,
          "files:",
          `  - url: ${file}`,
          `    sha512: ${sha512}`,
          `    size: ${release.length}`,
          `path: ${file}`,
          `sha512: ${sha512}`,
          "releaseDate: '2026-01-01T00:00:00.000Z'",
          "",
        ].join("\n"),
      );
    else if (request.url === `/${file}`) response.end(release);
    else response.writeHead(404).end();
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  // SAFETY: the port comes from a TCP listener, so the address is never a pipe name.
  const { port } = server.address() as AddressInfo;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  };

  try {
    await run({ url: `http://127.0.0.1:${port}`, stop });
  } finally {
    await stop();
  }
}

async function installed(desktop: DesktopFixture) {
  const appImage = path.join(desktop.directory, "Chef.AppImage");
  const manifest = JSON.parse(extractFile(desktop.appArchive, "package.json").toString());

  await writeFile(appImage, "the installed Chef\n", { mode: 0o755 });

  return { appImage, version: String(manifest.version) };
}

test("an outdated Chef offers its update, installs it and restarts into it", async () => {
  await withDesktop(async (desktop) => {
    const { appImage, version } = await installed(desktop);

    await withFeed("999.0.0", async (feed) => {
      const window = await desktop.launch({ CHEF_UPDATE_URL: feed.url, APPIMAGE: appImage });
      const notice = window.getByRole("listitem").filter({ hasText: "Chef 999.0.0" });

      await expect(notice).toContainText("Chef 999.0.0 is available");
      await expect(notice).toContainText(`You're on Chef ${version}.`);

      await window.getByRole("link", { name: "Settings", exact: true }).click();
      const updates = window.getByRole("region", { name: "Updates", exact: true });

      await expect(updates.getByRole("status")).toHaveText("Chef 999.0.0 is available.");
      await expect(updates.getByRole("button", { name: "Update", exact: true })).toBeVisible();

      await notice.getByRole("button", { name: "Update", exact: true }).click();

      await expect(notice).toContainText("Chef 999.0.0 is ready");
      await expect(notice).toContainText("Restart Chef to finish updating.");
      await expect(updates.getByRole("status")).toHaveText(
        "Chef 999.0.0 is ready. Restart Chef to finish updating.",
      );

      await expect(
        updates.getByRole("button", { name: "Restart to update", exact: true }),
      ).toBeVisible();

      const exited = once(desktop.application().process(), "exit");

      await notice.getByRole("button", { name: "Restart", exact: true }).click();

      expect(await exited).toEqual([0, null]);
      expect(await readFile(appImage, "utf8")).toBe(release);
      await expect
        .poll(() =>
          readFile(path.join(desktop.directory, "relaunched"), "utf8").catch(() => undefined),
        )
        .toBe("relaunched\n");
    });
  });
});

test("an up-to-date Chef stays quiet and reports a feed it cannot reach", async () => {
  await withDesktop(async (desktop) => {
    const { appImage, version } = await installed(desktop);

    await withFeed(version, async (feed) => {
      const window = await desktop.launch({ CHEF_UPDATE_URL: feed.url, APPIMAGE: appImage });

      await window.getByRole("link", { name: "Settings", exact: true }).click();
      const updates = window.getByRole("region", { name: "Updates", exact: true });
      const check = updates.getByRole("button", { name: "Check for updates", exact: true });

      await expect(window.getByTestId("app-version")).toHaveText(`Chef ${version}`);
      await expect(updates.getByRole("status")).toHaveText("Chef is up to date.");
      await expect(window.getByRole("listitem").filter({ hasText: "is available" })).toHaveCount(0);

      await feed.stop();
      await check.click();

      await expect(updates.getByRole("status")).toHaveText(
        "Chef couldn't check for updates. Try again later.",
      );

      await expect(check).toBeEnabled();
    });
  });
});

test("a Chef that was not installed from a release does not offer updates", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch();

    await window.getByRole("link", { name: "Settings", exact: true }).click();
    const updates = window.getByRole("region", { name: "Updates", exact: true });

    await expect(updates.getByRole("status")).toHaveText(
      "This build of Chef doesn't update itself.",
    );

    await expect(updates.getByRole("button")).toHaveCount(0);
  });
});
