/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import { isNewerRelease, releaseNumber } from "../src/renderer/pages/settings/lib/tools";

describe("CLI release versions", () => {
  test.each([
    ["1.3.0", "1.3.0"],
    ["omp/18.12.5", "18.12.5"],
    ["omp v18.12.5", "18.12.5"],
    ["1.19.3", "1.19.3"],
    ["2.1.4 (Claude Code)", "2.1.4"],
    ["codex-cli 0.46.0", "0.46.0"],
    ["v1.0.0-beta.2", "1.0.0-beta.2"],
  ])("%p reads as %p", (output, version) => {
    expect(releaseNumber(output)).toBe(version);
  });

  test("output without a release number has none", () => {
    expect(releaseNumber("fake-acp")).toBeUndefined();
    expect(releaseNumber(null)).toBeUndefined();
  });

  test("an update is offered only for a strictly newer release", () => {
    expect(isNewerRelease("18.13.0", releaseNumber("omp/18.12.5")!)).toBe(true);
    expect(isNewerRelease("18.12.5", releaseNumber("omp/18.12.5")!)).toBe(false);
    expect(isNewerRelease("1.10.0", "1.9.9")).toBe(true);
    expect(isNewerRelease("1.3.0", "1.4.0")).toBe(false);
  });
});
