/// <reference types="bun-types" />

import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Mission } from "@chef/domain";

import { missionPullRequests } from "../src/forge/pull-requests";
import { git } from "../src/workspaces/git";

const { signal } = new AbortController();
const repositoryId = "00000000-0000-4000-8000-000000000001";
let workspacePath: string;

const fixtureGit = (...args: string[]) =>
  execFileSync("git", ["-C", workspacePath, ...args], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });

const mission = (): Mission => ({
  id: "00000000-0000-4000-8000-000000000003",
  projectId: null,
  harnessId: null,
  agentAccountId: null,
  model: null,
  effort: null,
  approvalMode: "ask",
  name: "Work",
  mode: "worktree",
  workspaces: [{ repositoryId, workspacePath, branch: "main" }],
  lastActivityAt: new Date(0).toISOString(),
  lastReadAt: null,
  archivedAt: null,
  parentMissionId: null,
  ownerBotId: null,
  startedFrom: null,
});

beforeAll(async () => {
  workspacePath = await realpath(await mkdtemp(path.join(tmpdir(), "chef-git-index-lock-")));
  fixtureGit("init", "--initial-branch=main");
  await writeFile(path.join(workspacePath, "README.md"), "Committed\n");
  fixtureGit("add", ".");
  fixtureGit("-c", "user.name=Chef", "-c", "user.email=chef@example.com", "commit", "-m", "First");
});

afterAll(() => rm(workspacePath, { recursive: true, force: true }));

async function indexWrittenBy<A>(read: () => Promise<A>): Promise<boolean> {
  const index = path.join(workspacePath, ".git", "index");
  const touched = new Date(Date.now() - 60_000 * (1 + Math.random()));
  await utimes(path.join(workspacePath, "README.md"), touched, touched);
  const before = await stat(index, { bigint: true });
  await read();
  const after = await stat(index, { bigint: true });

  return before.ino !== after.ino || before.mtimeNs !== after.mtimeNs;
}

test("Chef's Git reads never take the index lock an agent or a user needs, even when Git would refresh the index", async () => {
  expect(await indexWrittenBy(async () => fixtureGit("status"))).toBe(true);
  expect(await indexWrittenBy(() => missionPullRequests(mission(), [], signal))).toBe(false);
  expect(await indexWrittenBy(() => git(workspacePath, ["status", "--porcelain"], signal))).toBe(
    false,
  );

  expect(await indexWrittenBy(() => git(workspacePath, ["diff", "HEAD"], signal))).toBe(false);
});
