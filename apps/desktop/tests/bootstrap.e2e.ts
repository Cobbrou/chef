import { test, expect } from "@playwright/test";
import { _electron as electron, type ElectronApplication } from "playwright";
import { decodeResponse, type Response } from "@chef/protocol";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { createConnection } from "node:net";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import WebSocket from "ws";

const desktopRoot = process.cwd();
const require = createRequire(path.join(desktopRoot, "package.json"));
const electronExecutable = require("electron") as string;
const execFileAsync = promisify(execFile);

async function snapshotFromSocket(socketPath: string): Promise<string> {
  const ws = new WebSocket("ws://localhost/", {
    createConnection: () => createConnection(socketPath),
  });
  try {
    const opened = Promise.withResolvers<void>();
    ws.once("open", opened.resolve);
    ws.once("error", opened.reject);
    await opened.promise;
    const reply = Promise.withResolvers<Response>();
    ws.once("message", (message) => {
      try {
        reply.resolve(decodeResponse(JSON.parse(message.toString())));
      } catch (error) {
        reply.reject(error);
      }
    });
    ws.once("error", reply.reject);
    ws.send(JSON.stringify({ id: "after-close", command: { type: "snapshot" } }));
    const response = await reply.promise;
    if (response.type === "error") throw new Error(response.message);
    if (response.type !== "snapshot") throw new Error("Expected snapshot response");
    return response.snapshot.machine.id;
  } finally {
    if (ws.readyState === WebSocket.OPEN) ws.close();
  }
}

test("local daemon survives desktop close and keeps machine identity", async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), "chef-desktop-e2e-"));
  const repository = path.join(dataDir, "sample-project");
  const bareRepository = path.join(dataDir, "bare-project.git");
  const repositorySubdirectory = path.join(repository, "src");
  const socketPath = path.join(dataDir, "daemon.sock");
  let app: ElectronApplication | undefined;
  const launchDesktop = () => electron.launch({
    executablePath: electronExecutable,
    args: [desktopRoot, `--user-data-dir=${path.join(dataDir, "electron-profile")}`],
    cwd: desktopRoot,
    env: { ...process.env, CHEF_DATA_DIR: dataDir },
  });

  try {
    execFileSync("git", ["init", "--initial-branch=main", repository]);
    execFileSync("git", ["init", "--bare", "--initial-branch=main", bareRepository]);
    await mkdir(repositorySubdirectory);
    app = await launchDesktop();
    let window = await app.firstWindow();
    await expect(window.getByText("Service local connecté")).toBeVisible();
    await expect(window.getByRole("heading", { name: "Aucun projet pour le moment" })).toBeVisible();
    for (const invalidPath of [path.join(dataDir, "missing"), dataDir, bareRepository, path.join(repository, ".git")]) {
      await test.step(`Reject unusable repository: ${path.basename(invalidPath)}`, async () => {
        await window.getByLabel("Chemin du dépôt Git").fill(invalidPath);
        await window.getByRole("button", { name: "Importer le projet", exact: true }).click();
        await expect(window.getByRole("alert")).toBeVisible();
        await expect(window.getByLabel("Chemin du dépôt Git")).toBeFocused();
        await window.reload();
        await expect(window.getByRole("heading", { name: "Aucun projet pour le moment" })).toBeVisible();
      });
    }
    await window.getByLabel("Chemin du dépôt Git").fill(repository);
    await window.getByRole("button", { name: "Importer le projet", exact: true }).click();
    await window.getByRole("link", { name: /^sample-project(?:\s|$)/ }).click();
    await expect(window.getByRole("heading", { name: "sample-project", exact: true })).toBeVisible();
    const projectUrl = window.url();
    expect(decodeURIComponent(new URL(projectUrl).hash)).not.toContain(repository);
    await window.getByRole("link", { name: "Retour aux projets", exact: true }).click();
    await expect(window.getByRole("link", { name: /^sample-project(?:\s|$)/ })).toBeVisible();
    await window.goBack();
    await expect(window.getByRole("heading", { name: "sample-project", exact: true })).toBeVisible();
    await window.goForward();
    await expect(window.getByRole("link", { name: /^sample-project(?:\s|$)/ })).toBeVisible();
    await window.getByLabel("Chemin du dépôt Git").fill(repositorySubdirectory);
    await window.getByRole("button", { name: "Importer le projet", exact: true }).click();
    await expect(window.getByLabel("Chemin du dépôt Git")).toHaveValue("");
    await expect(window.getByRole("link", { name: /^sample-project(?:\s|$)/ })).toHaveCount(1);
    await window.getByRole("link", { name: /^sample-project(?:\s|$)/ }).click();
    await expect(window).toHaveURL(projectUrl);
    await expect(window.getByText(repository, { exact: true })).toBeVisible();
    await window.evaluate(() => { location.hash = "/projects/not-a-project"; });
    await expect(window.getByRole("alert")).toBeVisible();
    await window.getByRole("link", { name: "Retour aux projets", exact: true }).click();
    await expect(window.getByRole("link", { name: /^sample-project(?:\s|$)/ })).toBeVisible();
    const initiallyDark = await window.locator("html").evaluate((element) => element.classList.contains("dark"));
    await window.getByRole("button", { name: `Passer au thème ${initiallyDark ? "clair" : "sombre"}` }).click();
    await expect.poll(() => window.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(!initiallyDark);
    await window.reload();
    await expect.poll(() => window.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(!initiallyDark);
    await expect(window.getByRole("link", { name: "Projets" })).toHaveAttribute("aria-current", "page");
    await window.getByRole("button", { name: "Afficher ou masquer la navigation" }).click();
    await expect(window.getByText("chef.")).toBeHidden();
    await window.keyboard.press("Meta+b");
    await expect(window.getByText("chef.")).toBeVisible();
    await window.setViewportSize({ width: 720, height: 600 });
    await window.getByRole("button", { name: "Afficher ou masquer la navigation" }).click();
    await expect(window.getByRole("dialog", { name: "Navigation" })).toBeVisible();
    await window.getByRole("link", { name: "Projets" }).click();
    await expect(window.getByRole("dialog", { name: "Navigation" })).toBeHidden();
    const machineId = await window.getByTestId("machine-id").innerText();
    await window.getByRole("link", { name: /^sample-project(?:\s|$)/ }).click();
    await window.reload();
    await expect(window.getByRole("heading", { name: "sample-project", exact: true })).toBeVisible();
    expect(machineId).not.toBe("");
    await app.close();
    app = undefined;

    expect(await snapshotFromSocket(socketPath)).toBe(machineId);

    app = await launchDesktop();
    window = await app.firstWindow();
    await expect(window.getByText("Service local connecté")).toBeVisible();
    await expect.poll(() => window.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(!initiallyDark);
    await expect(window.getByTestId("machine-id")).toHaveText(machineId);
    await expect(window.getByRole("heading", { name: "sample-project", exact: true })).toBeVisible();
    await expect(window).toHaveURL(projectUrl);

    const { stdout } = await execFileAsync("lsof", ["-t", socketPath]);
    for (const pid of new Set(stdout.trim().split(/\s+/).map(Number))) {
      if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) process.kill(pid, "SIGTERM");
    }
    await expect(window.getByRole("heading", { name: "Connexion interrompue" })).toBeVisible();
    await expect(window.getByText("Connexion au service local interrompue")).toBeVisible();
    await window.getByRole("button", { name: "Réessayer" }).click();
    await expect(window.getByText("Service local connecté")).toBeVisible();
    await expect(window.getByTestId("machine-id")).toHaveText(machineId);
    await expect(window.getByText("Service local reconnecté")).toBeVisible();
    await expect(window.getByRole("heading", { name: "sample-project", exact: true })).toBeVisible();
    await window.getByRole("link", { name: "Retour aux projets", exact: true }).click();
    await expect(window.getByRole("link", { name: /^sample-project(?:\s|$)/ })).toBeVisible();
  } finally {
    await app?.close();
    // The daemon intentionally outlives Electron; locate only this test's socket owner.
    try {
      const { stdout } = await execFileAsync("lsof", ["-t", socketPath]);
      for (const pid of stdout.trim().split(/\s+/).map(Number)) {
        if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) process.kill(pid, "SIGTERM");
      }
    } catch { /* A failed launch may never have opened a socket. */ }
    await rm(dataDir, { recursive: true, force: true });
  }
});
