import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { withDesktop } from "./desktop-fixture";

test("packaged Chef runs its daemon on the Node it ships", async () => {
  await withDesktop(async (desktop) => {
    const environment: Record<string, string> = {};

    // SAFETY: a Windows process is found by its `.exe`, which a script cannot stand in for; there the test only proves the packaged daemon starts.
    if (process.platform !== "win32") {
      const broken = path.join(desktop.directory, "broken-node");

      await mkdir(broken);
      await writeFile(path.join(broken, "node"), "#!/bin/sh\nexit 1\n");
      await chmod(path.join(broken, "node"), 0o755);
      environment.PATH = `${broken}${path.delimiter}${process.env.PATH}`;
    }

    const window = await desktop.launch(environment);

    await expect
      .poll(() =>
        window.evaluate(async () => (await globalThis.window.chef.connectionState()).connected),
      )
      .toBe(true);

    await window.getByRole("link", { name: "Settings", exact: true }).click();

    await expect(window.getByTestId("machine-id")).toHaveText(/^[0-9a-f-]{36}$/);
  });
});
