import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { desktopOnlyReason, mobileParity } from "./mobile-parity.mjs";

const desktop = "apps/desktop/src/renderer/pages/home/ui/Home.tsx";
const mobile = "apps/mobile/src/screens/new-view.tsx";

const status = (change) =>
  mobileParity({ title: "feat(home): greet by name", body: "", files: [desktop], ...change })
    .status;

test("a feature on the desktop alone fails", () => {
  expect(status({})).toBe("missing");
  expect(status({ title: "feat!: greet by name" })).toBe("missing");
  expect(status({ files: [desktop, "apps/mobile/README.md"] })).toBe("missing");
});

test("a feature in both apps passes", () => {
  expect(status({ files: [desktop, mobile] })).toBe("both");
});

test("fixes and features outside the desktop app are not concerned", () => {
  expect(status({ title: "fix(home): align the greeting" })).toBe("not-concerned");
  expect(status({ files: ["apps/daemon/src/index.ts"] })).toBe("not-concerned");
});

test("an exception needs its reason in the description", () => {
  expect(status({ body: "# Notes\n\n- Desktop only: phones have no menu bar.\n" })).toBe(
    "exception",
  );

  expect(desktopOnlyReason("**Desktop only:** no window to resize\r\n")).toBe(
    "no window to resize",
  );

  expect(desktopOnlyReason("Desktop only:\n\nTests: none")).toBeNull();
  expect(desktopOnlyReason("Desktop only: <reason>")).toBeNull();
  expect(desktopOnlyReason("<!--\nDesktop only: hidden\n-->")).toBeNull();
});

test("the untouched template states no exception", () => {
  const template = new URL("../.github/pull_request_template.md", import.meta.url);

  expect(desktopOnlyReason(readFileSync(template, "utf8"))).toBeNull();
});
