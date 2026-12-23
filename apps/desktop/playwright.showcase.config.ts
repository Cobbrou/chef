import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.showcase.ts",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"]],
});
