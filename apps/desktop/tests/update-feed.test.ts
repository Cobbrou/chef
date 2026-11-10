/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import { diskImageUrl } from "../src/main/update-feed";

describe("diskImageUrl", () => {
  const files = [
    "Chef-1.2.0-mac-x64.zip",
    "Chef-1.2.0-mac-x64.dmg",
    "Chef-1.2.0-mac-arm64.zip",
    "Chef-1.2.0-mac-arm64.dmg",
  ];

  test("opens the disk image built for this processor", () => {
    expect(diskImageUrl("https://updates.example/chef", files, "arm64")).toBe(
      "https://updates.example/chef/Chef-1.2.0-mac-arm64.dmg",
    );

    expect(diskImageUrl("https://updates.example/chef/", files, "x64")).toBe(
      "https://updates.example/chef/Chef-1.2.0-mac-x64.dmg",
    );
  });

  test("has nothing to open when the release skipped this processor", () => {
    expect(diskImageUrl("https://updates.example/chef", files.slice(0, 2), "arm64")).toBeNull();
  });
});
