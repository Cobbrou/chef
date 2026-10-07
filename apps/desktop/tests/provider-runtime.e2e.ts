import { execFileSync } from "node:child_process";
import { chmod, copyFile, mkdir, readFile, symlink } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { installClaudeFixture } from "./claude-fixture";
import { withDesktop } from "./desktop-fixture";

type Spawn = { kind: "spawn"; executable: string; arguments: string[] };

async function spawns(logFile: string) {
  // SAFETY: the controlled fixture writes one JSON object per log line.
  return (await readFile(logFile, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { kind: string })
    .filter((entry): entry is Spawn => entry.kind === "spawn");
}

async function openDefaultClaudeAccount(window: Page) {
  const reply = await window.evaluate(() => globalThis.window.chef.request({ type: "snapshot" }));

  if (reply.type !== "snapshot") throw new Error("Expected authoritative snapshot");
  const account = reply.snapshot.agentAccounts.find(
    (item) => item.harnessId === "claude" && item.configDirectory === null,
  );

  if (!account) throw new Error("Expected the default Claude account");
  await window
    .getByRole("button", { name: `Account details for ${account.name}`, exact: true })
    .click();
}

test("Provider runtime and model settings reach the next Run and survive restart", async () => {
  test.skip(process.platform === "win32", "Controlled Claude CLI fixture uses a POSIX executable");
  test.setTimeout(120_000);
  await withDesktop(async (desktop) => {
    const fixture = await installClaudeFixture(desktop.directory);
    await symlink(process.execPath, path.join(fixture.binDirectory, "node"));
    const gitExecutable = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    await symlink(gitExecutable, path.join(fixture.binDirectory, "git"));
    const customDirectory = path.join(desktop.directory, "custom claude");
    const customBinary = path.join(customDirectory, "claude-beta");
    await mkdir(customDirectory);
    await copyFile(path.join(fixture.binDirectory, "claude"), customBinary);
    await chmod(customBinary, 0o700);
    const environment = {
      PATH: fixture.binDirectory,
      CHEF_NODE_EXECUTABLE: process.execPath,
      CHEF_FIXTURE_PID_FILE: fixture.pidFile,
      CHEF_FIXTURE_LOG_FILE: fixture.logFile,
      CHEF_FIXTURE_GATE: path.join(desktop.directory, "gate"),
    };

    let window = await desktop.launch(environment);

    await window.emulateMedia({ reducedMotion: "reduce" });
    await window.evaluate(() => {
      location.hash = "/settings/accounts";
    });

    await openDefaultClaudeAccount(window);

    const runtime = window.getByRole("region", { name: "Runtime", exact: true });
    const binaryPath = runtime.getByLabel("Binary path", { exact: true });
    const autoCompact = runtime.getByLabel("Auto-compact after", { exact: true });
    const launchArguments = runtime.getByLabel("Launch arguments", { exact: true });

    await autoCompact.fill("99");
    await autoCompact.press("Enter");

    await expect(autoCompact).toHaveAttribute("aria-invalid", "true");
    await expect(runtime.getByRole("alert")).toBeVisible();

    await autoCompact.fill("250000");
    await autoCompact.press("Enter");

    await expect(autoCompact).not.toHaveAttribute("aria-invalid", "true");

    await launchArguments.fill(`--chrome --append-system-prompt "be brief"`);
    await launchArguments.press("Enter");
    await binaryPath.fill(customBinary);
    await binaryPath.press("Enter");

    const models = window.getByRole("region", { name: "Models", exact: true });

    await expect(models.getByText("fixture-opus", { exact: true })).toBeVisible();
    await expect(models.getByText("Fast mode · Reasoning", { exact: true })).toBeVisible();

    await desktop.resize(1100, 600);

    expect(
      await window.evaluate(() => {
        const main = document.getElementById("main-content")!;
        const page = document.scrollingElement!;

        return {
          pageScrolls: page.scrollHeight > page.clientHeight,
          mainScrolls: main.scrollHeight > main.clientHeight,
        };
      }),
    ).toEqual({ pageScrolls: false, mainScrolls: true });

    await models.getByRole("switch", { name: "Show Fixture Opus", exact: true }).click();

    await expect(
      models.getByRole("switch", { name: "Show Fixture Opus", exact: true }),
    ).not.toBeChecked();

    await models.getByRole("button", { name: "Favorite Fixture Haiku", exact: true }).click();

    await expect(
      models.getByRole("list", { name: "Favorites", exact: true }).getByText("Fixture Haiku"),
    ).toBeVisible();

    await models.getByRole("button", { name: "Add custom model", exact: true }).click();
    await models.getByLabel("Model ID", { exact: true }).fill("fixture-opus");
    await models.getByRole("button", { name: "Add model", exact: true }).click();

    await expect(models.getByRole("alert")).toContainText("already exists");

    await models.getByLabel("Model ID", { exact: true }).fill("claude-custom-1");
    await models.getByLabel("Display name (optional)", { exact: true }).fill("My Custom");
    await models.getByRole("button", { name: "Add model", exact: true }).click();

    await expect(models.getByText("claude-custom-1", { exact: true })).toBeVisible();

    await desktop.close();
    await desktop.stopDaemon();
    window = await desktop.launch(environment);
    await window.evaluate(() => {
      location.hash = "/settings/accounts";
    });

    await openDefaultClaudeAccount(window);

    const restored = window.getByRole("region", { name: "Runtime", exact: true });

    await expect(restored.getByLabel("Binary path", { exact: true })).toHaveValue(customBinary);
    await expect(restored.getByLabel("Auto-compact after", { exact: true })).toHaveValue("250000");
    await expect(restored.getByLabel("Launch arguments", { exact: true })).toHaveValue(
      `--chrome --append-system-prompt "be brief"`,
    );

    await expect(
      window
        .getByRole("region", { name: "Models", exact: true })
        .getByRole("list", { name: "Favorites", exact: true })
        .getByText("Fixture Haiku"),
    ).toBeVisible();

    const project = await window.evaluate(() =>
      globalThis.window.chef.request({ type: "create-project", name: "Runtime", sources: [] }),
    );

    if (project.type !== "project-created") throw new Error("Expected a real empty Project");
    await window.getByRole("link", { name: "Exit settings", exact: true }).click();
    await window.getByRole("link", { name: "New thread", exact: true }).click();
    const provider = window.getByRole("combobox", { name: "Provider", exact: true });

    await expect(provider).toContainText("Claude");

    const model = window.getByRole("combobox", { name: "Model", exact: true });
    await model.click();

    await expect(window.getByRole("option", { name: "Fixture Opus" })).toHaveCount(0);

    const options = await window.getByRole("option").allTextContents();

    expect(options).toEqual(["Default", "Fixture Haiku", "My Custom"]);

    await window.getByRole("option", { name: "Fixture Haiku", exact: true }).click();
    await window.getByLabel("Prompt", { exact: true }).fill("Use the configured runtime");
    await window.getByRole("button", { name: "Start conversation", exact: true }).click();

    await expect
      .poll(async () =>
        (await spawns(fixture.logFile)).some((spawn) => spawn.arguments.includes("--model")),
      )
      .toBe(true);

    const runs = await spawns(fixture.logFile);
    const main = runs.find((spawn) => spawn.arguments.includes("--model"))!;

    expect(main.executable).toBe(customBinary);
    expect(main.arguments[main.arguments.indexOf("--model") + 1]).toBe("fixture-haiku");
    expect(main.arguments.slice(-3)).toEqual(["--chrome", "--append-system-prompt", "be brief"]);
    expect(main.arguments.join(" ")).toContain('"autoCompactWindow":250000');
  });
});
