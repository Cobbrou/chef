import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, test, unique } from "e2e";

let directory: string;

beforeEach(async () => {
  // Canonical path: the daemon stores repositories by their real location (/private/var on macOS).
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-e2e-repo-")));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("a new empty Project opens on its detail page", async ({ app, screen }) => {
  await app.open("/");

  await expect(screen.getByRole("heading", "No projects yet")).toBeVisible();

  await screen.getByRole("button", "Add project").tap();
  const drawer = screen.getByRole("dialog", "Add project");
  await drawer.getByLabel("Project name").fill("sample-project");
  await drawer.getByRole("button", "Create project").tap();

  await expect(screen.getByRole("heading", "sample-project")).toBeVisible();
  await expect(screen.getByText("No repositories yet")).toBeVisible();
});

test(
  "the agent imports a local Git repository as a Project",
  { tags: ["agent"] },
  async ({ app, agent, screen }) => {
    const repository = path.join(directory, "kitchen");
    execFileSync("git", ["init", "--quiet", "--initial-branch=main", repository]);
    await app.open("/");

    await agent.act('Add a project named "kitchen" from the local Git repository at {path}', {
      params: { path: unique(repository) },
    });

    await expect(screen.getByRole("heading", "kitchen")).toBeVisible();
    await expect(
      screen.getByRole("list", "Project repositories").getByText(repository),
    ).toBeVisible();
  },
);

test(
  "a folder that is not a Git repository is refused",
  { tags: ["agent"] },
  async ({ app, agent, screen }) => {
    const folder = path.join(directory, "notes");
    await mkdir(folder);
    await app.open("/");

    // Refusing the folder is the outcome under test, so the goal must not count it as a failure.
    // The drawer drops a typed path that was never added, so the goal names the Add step.
    await agent.act(
      'In Add project, add the local folder {path} to the repositories, name the project "notes" ' +
        "and create it once. The step is done once Create project is pressed, whether Chef " +
        "accepts or rejects the folder.",
      { params: { path: unique(folder) } },
    );

    await agent.assert("an error explains that the folder is not a Git repository", {
      agent: "jev",
    });

    // Focus depends on whatever the agent did after submitting, so check the visible refusal.
    await expect(screen.getByRole("alert")).toContainText("isn't a usable Git repository");
  },
);
