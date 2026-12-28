import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect } from "@playwright/test";
import type { Page } from "playwright";

export async function writePlugin(
  directory: string,
  { id, name, ...parts }: { id: string; name: string; app?: string; daemon?: string },
): Promise<string> {
  const folder = path.join(directory, id);
  const written = Object.entries(parts);
  const files = Object.fromEntries(written.map(([part]) => [part, `dist/${part}.js`]));

  await mkdir(path.join(folder, "dist"), { recursive: true });
  await writeFile(
    path.join(folder, "package.json"),
    JSON.stringify({
      name: `chef-${id}`,
      version: "1.0.0",
      type: "module",
      chef: { id, name, sdk: "^0.1.0", ...files },
    }),
  );

  await Promise.all(
    written.map(([part, code]) => writeFile(path.join(folder, "dist", `${part}.js`), code)),
  );

  return folder;
}

export async function install(window: Page, source: string, name: string) {
  await window.getByRole("button", { name: "Add plug-in", exact: true }).first().click();
  await window.getByLabel("Source", { exact: true }).fill(source);
  await window.getByRole("button", { name: "Install", exact: true }).click();

  await expect(window.getByRole("switch", { name: `Enable ${name}`, exact: true })).toBeChecked({
    timeout: 20_000,
  });
}
