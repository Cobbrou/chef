import { test, expect } from "@playwright/test";
import { chromium, type Browser } from "playwright";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "vite";

test("development renderer loads workspace UI dependencies", async () => {
  const desktopRoot = process.cwd();
  const cacheDir = await mkdtemp(path.join(tmpdir(), "chef-vite-"));
  const server = await createServer({
    root: desktopRoot,
    configFile: path.join(desktopRoot, "vite.renderer.config.ts"),
    cacheDir,
    server: { host: "127.0.0.1", port: 0 },
  });
  let browser: Browser | undefined;
  try {
    await server.listen();
    const url = server.resolvedUrls?.local[0];
    if (!url) throw new Error("Development renderer URL is missing");

    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(window, "chef", {
        value: {
          snapshot: async () => ({ machine: { id: "test-machine" }, projects: [] }),
          onConnectionChange: () => () => {},
        },
      });
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Aucun projet pour le moment" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await browser?.close();
    await server.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
