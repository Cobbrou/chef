import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

import type { Command, Reply } from "@chef/protocol";
import { expect, test } from "@playwright/test";
import { Schema } from "effect";
import type { Page } from "playwright";

import { withDesktop } from "./desktop-fixture";

async function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

const fixtures = path.join(process.cwd(), "..", "daemon", "tests", "fixtures");

async function installUpdatableCli(
  bin: string,
  name: string,
  prefix: string,
  versions: [string, string],
) {
  const state = path.join(bin, `${name}.version`);
  const fixture = path.join(fixtures, name === "pi" ? "controlled-pi.mjs" : "fake-acp-agent.mjs");

  await writeFile(state, versions[0]);
  await writeFile(
    path.join(bin, name),
    `#!/usr/bin/env node
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const [command] = process.argv.slice(2);
if (command === "--version") {
  console.log(${JSON.stringify(prefix)} + readFileSync(${JSON.stringify(state)}, "utf8"));
} else if (command === "update" || command === "upgrade") {
  appendFileSync(${JSON.stringify(path.join(bin, `${name}.log`))}, process.argv.slice(2).join(" ") + "\\n");
  writeFileSync(${JSON.stringify(state)}, ${JSON.stringify(versions[1])});
} else {
  await import(${JSON.stringify(fixture)});
}
`,
  );

  await chmod(path.join(bin, name), 0o700);
}

let registry: Server | undefined;

test.afterEach(() => {
  registry?.close();
});

test("Pi, OMP and OpenCode cards show their CLI version and update it like Claude and Codex", async () => {
  test.skip(process.platform === "win32", "The controlled CLIs are POSIX executables");
  test.setTimeout(120_000);

  const latest: Record<string, string> = {
    "@earendil-works/pi-coding-agent": "1.4.0",
    "@oh-my-pi/pi-coding-agent": "18.13.0",
    "opencode-ai": "1.19.3",
  };

  registry = createServer((incoming, response) => {
    const name = decodeURIComponent(incoming.url!.slice(1).replace(/\/latest$/, ""));
    const version = latest[name];

    response.writeHead(version ? 200 : 404, { "content-type": "application/json" });
    response.end(JSON.stringify(version ? { name, version } : { error: "Not found" }));
  });

  registry.listen(0, "127.0.0.1");
  await once(registry, "listening");
  const { port } = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }))(
    registry.address(),
  );

  await withDesktop(async (desktop) => {
    const bin = path.join(desktop.directory, "harness-bin");
    await mkdir(bin);
    await installUpdatableCli(bin, "pi", "", ["1.3.0", "1.4.0"]);
    await installUpdatableCli(bin, "omp", "omp/", ["18.12.5", "18.13.0"]);
    await installUpdatableCli(bin, "opencode", "", ["1.19.3", "1.19.3"]);
    await symlink(process.execPath, path.join(bin, "node"));
    const gitExecutable = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    await symlink(gitExecutable, path.join(bin, "git"));
    const window = await desktop.launch({
      PATH: bin,
      CHEF_NODE_EXECUTABLE: process.execPath,
      CHEF_TEST_ACP_FLAGS: "--models-config",
      NPM_CONFIG_REGISTRY: `http://127.0.0.1:${port}/`,
    });

    await desktop.resize(1100, 1000);
    await window.emulateMedia({ reducedMotion: "reduce" });

    for (const [harnessId, name] of [
      ["pi", "Pi"],
      ["omp", "OMP"],
      ["opencode-acp", "OpenCode (ACP)"],
    ] as const)
      expect(await request(window, { type: "create-agent-account", harnessId, name })).toEqual(
        expect.objectContaining({ type: "agent-account-created" }),
      );

    await window.evaluate(() => {
      location.hash = "/settings/accounts";
    });

    const pi = window.getByRole("region", { name: "Pi", exact: true });
    const omp = window.getByRole("region", { name: "OMP", exact: true });
    const openCode = window.getByRole("region", { name: "OpenCode (ACP)", exact: true });
    const updatePi = pi.getByRole("button", { name: "Update Pi to v1.4.0", exact: true });
    const updateOmp = omp.getByRole("button", { name: "Update OMP to v18.13.0", exact: true });

    await expect(updatePi).toHaveText("v1.3.0", { timeout: 20_000 });
    await expect(updateOmp).toHaveText("v18.12.5");
    await expect(openCode.getByText("v1.19.3", { exact: true }).first()).toBeVisible();
    await expect(openCode.getByRole("button", { name: /^Update OpenCode/ })).toHaveCount(0);
    await expect(
      window.getByRole("button", { name: "Account details for OMP", exact: true }),
    ).toContainText("Connected · Sign-in managed by OMP", { timeout: 20_000 });

    await desktop.screenshot(test.info().outputPath("after-version-pi-update-available.png"), pi);
    await desktop.screenshot(test.info().outputPath("after-version-omp-update-available.png"), omp);

    await updatePi.click();

    await expect(window.getByText("Pi updated to 1.4.0.", { exact: true })).toBeVisible({
      timeout: 20_000,
    });

    await expect(pi.getByText("v1.4.0", { exact: true }).first()).toBeVisible();
    await expect(pi.getByRole("button", { name: /^Update Pi/ })).toHaveCount(0);
    expect(await readFile(path.join(bin, "pi.log"), "utf8")).toBe("update --self --no-approve\n");

    await updateOmp.click();

    await expect(window.getByText("OMP updated to 18.13.0.", { exact: true })).toBeVisible({
      timeout: 20_000,
    });

    await expect(omp.getByRole("button", { name: /^Update OMP/ })).toHaveCount(0);
    expect(await readFile(path.join(bin, "omp.log"), "utf8")).toBe("update\n");

    await desktop.screenshot(test.info().outputPath("after-version-pi-updated.png"), pi);
    await desktop.screenshot(test.info().outputPath("after-version-omp-updated.png"), omp);
    await desktop.screenshot(test.info().outputPath("after-version-opencode-acp.png"), openCode);
  });
});
