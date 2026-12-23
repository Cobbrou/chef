/// <reference types="bun-types" />

import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  truncate,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  listWorkspaceDirectory,
  readWorkspaceFile,
  writeWorkspaceFile,
} from "../src/workspaces/explorer";

let directory: string;
let workspace: string;

beforeAll(async () => {
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-explorer-")));
  workspace = path.join(directory, "workspace");

  await mkdir(path.join(workspace, "src"), { recursive: true });
  await mkdir(path.join(workspace, ".git"));
  await writeFile(path.join(workspace, ".git", "config"), "[core]\n");
  await writeFile(path.join(workspace, "file10.txt"), "ten\n");
  await writeFile(path.join(workspace, "file2.txt"), "two\n");
  await writeFile(path.join(workspace, "src", "main.ts"), "export {};\n");
  await writeFile(path.join(workspace, "archive.bin"), Buffer.from([1, 0, 2]));
  await writeFile(path.join(workspace, "large.txt"), "");
  await truncate(path.join(workspace, "large.txt"), 2 * 1024 * 1024 + 1);
  await writeFile(path.join(directory, "secret.txt"), "outside\n");
  await symlink("src", path.join(workspace, "linked"));
  await symlink("file2.txt", path.join(workspace, "alias.txt"));
  await symlink("../secret.txt", path.join(workspace, "escape.txt"));
  await symlink("..", path.join(workspace, "parent"));
  await symlink(".git/config", path.join(workspace, "git-config"));
});

afterAll(() => rm(directory, { recursive: true, force: true }));

test("a folder lists its folders first, in natural order, without Git's own directory", async () => {
  expect(await listWorkspaceDirectory(workspace, "")).toEqual([
    { name: "linked", kind: "folder" },
    { name: "src", kind: "folder" },
    { name: "alias.txt", kind: "file" },
    { name: "archive.bin", kind: "file" },
    { name: "escape.txt", kind: "file" },
    { name: "file2.txt", kind: "file" },
    { name: "file10.txt", kind: "file" },
    { name: "git-config", kind: "file" },
    { name: "large.txt", kind: "file" },
    { name: "parent", kind: "file" },
  ]);

  expect(await listWorkspaceDirectory(workspace, "linked")).toEqual([
    { name: "main.ts", kind: "file" },
  ]);
});

test("links are followed inside the workspace and refused outside it", async () => {
  expect((await readWorkspaceFile(workspace, "alias.txt")).content).toMatchObject({
    kind: "text",
    text: "two\n",
  });

  for (const target of ["escape.txt", "../secret.txt", "parent/secret.txt"])
    expect(readWorkspaceFile(workspace, target)).rejects.toThrow("outside the workspace");

  expect(listWorkspaceDirectory(workspace, "..")).rejects.toThrow("outside the workspace");

  for (const target of [".git/config", "git-config"])
    expect(readWorkspaceFile(workspace, target)).rejects.toThrow("Git's own files");

  expect(readWorkspaceFile(workspace, "gone.txt")).rejects.toThrow("no longer exists");
});

test("binary and oversized files are reported without their contents", async () => {
  expect(await readWorkspaceFile(workspace, "archive.bin")).toEqual({
    path: "archive.bin",
    size: 3,
    content: { kind: "binary" },
  });

  expect((await readWorkspaceFile(workspace, "large.txt")).content).toEqual({ kind: "too-large" });
});

test("saving replaces the version it was read at and never overwrites a newer one", async () => {
  const file = path.join(workspace, "notes.txt");

  await writeFile(file, "\uFEFFfirst version, longer\n");
  const { content } = await readWorkspaceFile(workspace, "notes.txt");

  if (content.kind !== "text") throw new Error("Expected text");

  const saved = await writeWorkspaceFile(workspace, "notes.txt", "second\n", content.version);

  expect(saved.kind).toBe("saved");
  expect(await readFile(file, "utf8")).toBe("\uFEFFsecond\n");
  expect(await writeWorkspaceFile(workspace, "notes.txt", "third\n", content.version)).toEqual({
    kind: "conflict",
    reason: "changed",
  });

  expect(await readFile(file, "utf8")).toBe("\uFEFFsecond\n");

  await rm(file);

  expect(await writeWorkspaceFile(workspace, "notes.txt", "third\n", content.version)).toEqual({
    kind: "conflict",
    reason: "deleted",
  });

  expect((await writeWorkspaceFile(workspace, "notes.txt", "third\n", null)).kind).toBe("saved");
  expect(await readFile(file, "utf8")).toBe("third\n");
});

test("saving stays inside the workspace and out of Git's own files", async () => {
  for (const target of ["escape.txt", "../new.txt", "parent/new.txt"])
    expect(writeWorkspaceFile(workspace, target, "changed\n", null)).rejects.toThrow(
      "outside the workspace",
    );

  for (const target of [".git/config", ".git/hooks", "git-config"])
    expect(writeWorkspaceFile(workspace, target, "changed\n", null)).rejects.toThrow(
      "Git's own files",
    );

  expect(await readFile(path.join(directory, "secret.txt"), "utf8")).toBe("outside\n");
});
