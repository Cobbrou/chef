import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { createPackage, extractAll } from "@electron/asar";
import { expect, test } from "@playwright/test";

import { withDesktop, type DesktopFixture } from "./desktop-fixture";

async function installRelease(desktop: DesktopFixture, version: string) {
  const app = await mkdtemp(path.join(desktop.directory, "app-"));

  try {
    extractAll(desktop.appArchive, app);
    const manifest = JSON.parse(await readFile(path.join(app, "package.json"), "utf8"));

    await writeFile(path.join(app, "package.json"), JSON.stringify({ ...manifest, version }));
    await createPackage(app, desktop.appArchive);
  } finally {
    await rm(app, { recursive: true, force: true });
  }
}

function running(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
}

test("a newer Chef replaces the daemon its previous version left running", async () => {
  await withDesktop(async (desktop) => {
    const daemon = async () =>
      Number(await readFile(path.join(desktop.dataDirectory, "daemon.lock"), "utf8"));

    let window = await desktop.launch();

    await window.getByRole("link", { name: "Settings", exact: true }).click();
    const machineId = await window.getByTestId("machine-id").innerText();
    const previous = await daemon();

    await desktop.close();

    expect(running(previous)).toBe(true);

    await installRelease(desktop, "999.0.0");
    window = await desktop.launch();
    await window.getByRole("link", { name: "Settings", exact: true }).click();

    await expect(window.getByTestId("app-version")).toHaveText("Chef 999.0.0");
    await expect(window.getByTestId("machine-id")).toHaveText(machineId);
    await expect.poll(() => running(previous)).toBe(false);

    expect(await daemon()).not.toBe(previous);
    expect(
      await window.evaluate(async () => (await globalThis.window.chef.connectionState()).connected),
    ).toBe(true);
  });
});
