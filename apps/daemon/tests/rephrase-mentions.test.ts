/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import type { PromptMention } from "@chef/domain";

import { describe, maskMentions, unmaskMentions } from "../src/generation/rephrase";

const prompt = "fix @main.tsx with /better-ui please";

const mentions: PromptMention[] = [
  {
    start: 4,
    end: 13,
    target: { type: "file", repositoryId: crypto.randomUUID(), path: "src/main.tsx" },
  },
  { start: 19, end: 29, target: { type: "skill", name: "better-ui" } },
];

test("a mentioned issue or pull request is described by its forge and title", () => {
  const item = {
    type: "forge-item",
    hostname: "example.com",
    repository: "kitchen-dev/kitchen",
    number: 87,
    title: "Dark mode",
    state: "open",
    draft: false,
  } as const;

  expect(describe({ ...item, provider: "github", kind: "pull-request" })).toBe(
    'the GitHub pull request "Dark mode"',
  );

  expect(describe({ ...item, provider: "gitlab", kind: "pull-request" })).toBe(
    'the GitLab merge request "Dark mode"',
  );

  expect(describe({ ...item, provider: "gitlab", kind: "issue" })).toBe(
    'the GitLab issue "Dark mode"',
  );
});

test("rephrased prompts keep mentions the model moved and drop tokens it invented", () => {
  expect(maskMentions(prompt, mentions)).toBe("fix ⟦1⟧ with ⟦2⟧ please");

  const restored = unmaskMentions(
    "Using ⟦2⟧, fix the layout in ⟦1⟧. Ignore ⟦7⟧.",
    prompt,
    mentions,
  );

  expect(restored.prompt).toBe("Using /better-ui, fix the layout in @main.tsx. Ignore .");
  expect(restored.mentions).toEqual([
    { start: 6, end: 16, source: 1 },
    { start: 36, end: 45, source: 0 },
  ]);

  for (const mention of restored.mentions)
    expect(restored.prompt.slice(mention.start, mention.end)).toBe(
      prompt.slice(mentions[mention.source]!.start, mentions[mention.source]!.end),
    );
});
