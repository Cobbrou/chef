/// <reference types="bun-types" />

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { skillCatalog, skillLocation } from "../src/skills/catalog";
import { activeSkills, discoverSkills } from "../src/skills/discovery";
import { createSkill } from "../src/skills/documents";

let directory: string;

beforeEach(async () => {
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-skill-discovery-")));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const writeSkill = async (skills: string, name: string, description: string) => {
  await mkdir(path.join(skills, name), { recursive: true });
  await writeFile(
    path.join(skills, name, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\nFollow ${name}.\n`,
  );
};

const repository = async (name: string) => {
  const root = path.join(directory, name);

  await mkdir(path.join(root, ".git"), { recursive: true });

  return root;
};

test("on a name clash Built-in wins over Project, Project over Chef-installed, Chef-installed over User", async () => {
  const location = skillLocation(path.join(directory, "data"));
  const home = path.join(directory, "home");
  const kitchen = await repository("kitchen");

  for (const name of ["larder", "plating"])
    await createSkill(location, { name, description: `Installed ${name}`, content: "Chef." });

  await writeSkill(path.join(kitchen, ".agents", "skills"), "manage-agents", "Project impostor");
  await writeSkill(path.join(kitchen, ".claude", "skills"), "larder", "Project larder");
  await writeSkill(path.join(home, ".agents", "skills"), "plating", "User plating");
  await writeSkill(path.join(home, ".claude", "skills"), "knives", "User knives");

  const discovered = await discoverSkills({ location, home }, [kitchen]);
  const winners = (states: ReadonlyMap<string, boolean>) =>
    Object.fromEntries(
      activeSkills(discovered, states).map((skill) => [skill.name, skill.description]),
    );

  expect(winners(new Map())).toEqual({
    "manage-agents": expect.stringContaining("Create, edit or delete Chef agents"),
    larder: "Project larder",
    plating: "Installed plating",
    knives: "User knives",
  });

  expect(
    winners(
      new Map([
        [path.join(kitchen, ".claude", "skills", "larder"), false],
        [path.join(location.directory, "plating"), false],
        [path.join(home, ".claude", "skills", "knives"), false],
      ]),
    ),
  ).toEqual({
    "manage-agents": expect.stringContaining("Create, edit or delete Chef agents"),
    larder: "Installed larder",
    plating: "User plating",
  });
});

test("project skills come from the working directory up to the repository root, and each Project only sees its own", async () => {
  const location = skillLocation(path.join(directory, "data"));
  const kitchen = await repository("projects/kitchen");
  const bakery = await repository("projects/bakery");

  await writeSkill(path.join(directory, "projects", ".agents", "skills"), "outside", "Above");
  await writeSkill(path.join(kitchen, ".agents", "skills"), "knife-work", "Kitchen");
  await writeSkill(path.join(kitchen, "app", ".agents", "skills"), "app-only", "Kitchen app");
  await writeSkill(path.join(bakery, ".claude", "skills"), "proofing", "Bakery");

  const names = async (cwd: string) =>
    (await discoverSkills({ location, home: null }, [cwd]))
      .filter((skill) => skill.origin === "project")
      .map((skill) => skill.name);

  await mkdir(path.join(kitchen, "app", "src"), { recursive: true });

  expect(await names(path.join(kitchen, "app", "src"))).toEqual(["app-only", "knife-work"]);
  expect(await names(kitchen)).toEqual(["knife-work"]);
  expect(await names(bakery)).toEqual(["proofing"]);
  expect(await names(path.join(directory, "data"))).toEqual([]);
});

test("a worktree's project skills are turned off through the checkout's folder, as Settings lists them", async () => {
  const location = skillLocation(path.join(directory, "data"));
  const checkout = await repository("kitchen");
  const worktree = path.join(directory, "worktrees", "mission", "kitchen");
  const worktreeGit = path.join(checkout, ".git", "worktrees", "kitchen");

  await mkdir(worktreeGit, { recursive: true });
  await writeFile(path.join(worktreeGit, "commondir"), "../..\n");
  await mkdir(worktree, { recursive: true });
  await writeFile(path.join(worktree, ".git"), `gitdir: ${worktreeGit}\n`);

  for (const root of [checkout, worktree])
    await writeSkill(path.join(root, ".agents", "skills"), "knife-work", "Sharpen first");

  const catalog = await skillCatalog(location, {
    home: null,
    states: new Map([[path.join(checkout, ".agents", "skills", "knife-work"), false]]),
    projects: [{ id: "kitchen", name: "Kitchen", checkouts: [checkout] }],
  });

  expect(catalog.skills.filter((skill) => skill.source.type === "project")).toEqual([
    {
      name: "knife-work",
      description: "Sharpen first",
      source: { type: "project", projectId: "kitchen", projectName: "Kitchen" },
      directory: path.join(checkout, ".agents", "skills", "knife-work"),
      enabled: false,
    },
  ]);

  const [discovered] = (await discoverSkills({ location, home: null }, [worktree])).filter(
    (skill) => skill.origin === "project",
  );

  expect(discovered?.directory).toBe(path.join(worktree, ".agents", "skills", "knife-work"));
  expect(discovered?.key).toBe(path.join(checkout, ".agents", "skills", "knife-work"));

  const states = new Map(catalog.skills.map((skill) => [skill.directory, skill.enabled]));

  expect(
    activeSkills(await discoverSkills({ location, home: null }, [worktree]), states).map(
      (skill) => skill.name,
    ),
  ).toEqual(["manage-agents"]);
});
