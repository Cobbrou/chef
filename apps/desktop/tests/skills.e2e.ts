import { execFileSync } from "node:child_process";
import { access, chmod, copyFile, mkdir, readFile, symlink } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { withPiDesktop } from "./pi-fixture";

const skillsCli = path.join(process.cwd(), "tests", "fixtures", "skills-cli.mjs");

const pantry = Array.from({ length: 300 }, (_, index) => {
  const id = `recipe-${String(index).padStart(3, "0")}`;

  return { id, source: "acme/pantry", skillId: id, name: id, installs: 5000 - index };
});

async function startSkillsSh(): Promise<{ url: string; queries: string[]; server: Server }> {
  const queries: string[] = [];

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const query = url.searchParams.get("q") ?? "";
    queries.push(query);
    const skills = pantry.filter((skill) => skill.name.includes(query));

    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ query, skills, count: skills.length }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo; // SAFETY: a TCP server listening on a port reports an AddressInfo.

  return { url: `http://127.0.0.1:${port}`, queries, server };
}

test("Skills lists, edits and improves local skills, and installs read-only skills from skills.sh", async () => {
  test.skip(process.platform === "win32", "Uses an isolated POSIX executable PATH");
  test.setTimeout(120_000);
  const skillsSh = await startSkillsSh();

  try {
    await withPiDesktop(async (desktop, pi) => {
      const binDirectory = path.join(desktop.directory, "bin");
      await mkdir(binDirectory);
      await symlink(process.execPath, path.join(binDirectory, "node"));
      await copyFile(skillsCli, path.join(binDirectory, "npx"));
      await chmod(path.join(binDirectory, "npx"), 0o755);
      const git = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
      await symlink(git, path.join(binDirectory, "git"));
      const repository = path.join(desktop.directory, "kitchen");
      execFileSync(git, ["init", "--initial-branch=main", repository]);

      const { window } = await pi.launch({
        PATH: binDirectory,
        CHEF_NODE_EXECUTABLE: process.execPath,
        CHEF_SKILLS_SH_URL: skillsSh.url,
      });

      await window.emulateMedia({ reducedMotion: "reduce" });

      const project = await window.evaluate(
        (repositoryPath) =>
          globalThis.window.chef.request({
            type: "create-project",
            name: "Kitchen",
            sources: [{ type: "local", path: repositoryPath }],
          }),
        repository,
      );

      if (project.type !== "project-created") throw new Error("Expected a real Project");

      await window.getByRole("link", { name: "Skills", exact: true }).click();

      await expect(window.getByRole("heading", { name: "Skills", level: 1 })).toBeVisible();
      await expect(window.getByText("Teach Pi your first skill")).toBeVisible();

      const skillsDirectory = path.join(desktop.dataDirectory, "skills", ".agents", "skills");
      const yours = () => window.getByRole("list", { name: "Your skills", exact: true });
      const fromSkillsSh = () => window.getByRole("list", { name: "From skills.sh", exact: true });
      const editor = () => window.getByRole("region", { name: "Skill editor", exact: true });
      const instructions = () => editor().getByRole("textbox", { name: "Instructions" });
      const description = () => editor().getByRole("textbox", { name: "Description" });
      const saved = () => editor().getByText("Saved", { exact: true });

      await expect(window.getByText(`Stored in ${skillsDirectory}.`)).toBeVisible();

      await window.getByRole("button", { name: "New skill", exact: true }).first().click();
      const create = window.getByRole("form", { name: "New skill", exact: true });

      await create.getByLabel("Name", { exact: true }).fill("plate check");
      await create
        .getByLabel("Description", { exact: true })
        .fill("Check plating: rims and garnish");

      await create.getByRole("button", { name: "Create skill", exact: true }).click();

      await expect(create.getByText(/^Start with a letter or number/)).toBeVisible();
      await expect(create.getByLabel("Name", { exact: true })).toBeFocused();

      await create.getByLabel("Name", { exact: true }).fill("plate-check");
      await create.getByRole("button", { name: "Create skill", exact: true }).click();

      await expect(create).toHaveCount(0);
      await expect(editor().getByRole("heading", { name: "plate-check", level: 2 })).toBeVisible();
      await expect(instructions()).toBeFocused();
      await expect(yours().getByRole("button", { name: /^plate-check/ })).toContainText(
        "Check plating: rims and garnish",
      );

      await window.keyboard.type("# Plating");
      await window.keyboard.press("Enter");
      await window.keyboard.type("Wipe every rim.");

      await expect(saved()).toBeVisible();

      const skillFile = path.join(skillsDirectory, "plate-check", "SKILL.md");
      const stored = () => readFile(skillFile, "utf8");

      await expect
        .poll(stored)
        .toBe(
          '---\nname: plate-check\ndescription: "Check plating: rims and garnish"\n---\n# Plating\n\nWipe every rim.\n',
        );

      await description().fill("");

      await expect(editor().getByText("Not saved", { exact: true })).toBeVisible();

      await description().fill("Check every plate before service");

      await expect(saved()).toBeVisible();
      await expect.poll(stored).toContain("description: Check every plate before service\n");
      await expect(yours().getByRole("button", { name: /^plate-check/ })).toContainText(
        "Check every plate before service",
      );

      const ask = () => editor().getByRole("region", { name: "Ask AI", exact: true });
      const instruction = () => ask().getByRole("combobox", { name: "Instruction", exact: true });

      await editor().getByRole("button", { name: "Ask AI", exact: true }).click();

      await expect(ask()).toContainText("the whole skill");
      await expect(ask()).toContainText("It can read this skill’s files.");
      await expect(instruction()).toBeFocused();

      await instruction().fill("Check the sauce");
      await instruction().press("Enter");

      await expect(ask().getByRole("status")).toHaveText(
        "Applied “Check the sauce” to the whole skill",
      );

      await expect(instructions().getByRole("checkbox", { name: "Check the sauce" })).toBeVisible();
      await expect.poll(stored).toContain("## Checklist\n\n- [ ] Check the sauce\n");

      const assisted = pi.server.requests.filter((sent) => sent.kind === "skill");

      expect(assisted).toHaveLength(1);
      expect(assisted[0]!.tools.toSorted()).toEqual([
        "find",
        "grep",
        "ls",
        "read",
        "submit_result",
      ]);

      await ask().getByRole("button", { name: "Undo", exact: true }).click();

      await expect(ask()).toHaveCount(0);
      await expect(instructions().getByRole("checkbox")).toHaveCount(0);
      await expect.poll(stored).not.toContain("Checklist");

      await editor().getByRole("button", { name: "Ask AI", exact: true }).click();
      await instruction().fill("Describe as Checks plates and sauces before service");
      await instruction().press("Enter");

      await expect(ask().getByRole("status")).toHaveText(
        "Applied “Describe as Checks plates and sauces before service” to the whole skill and description",
      );

      await expect(description()).toHaveValue("Checks plates and sauces before service");
      await expect.poll(stored).toContain("description: Checks plates and sauces before service\n");

      await ask().getByRole("button", { name: /^Done/ }).click();

      await expect(ask()).toHaveCount(0);

      await instructions().getByText("Wipe every rim.").click({ clickCount: 3 });
      await window.keyboard.press("ControlOrMeta+j");

      await expect(ask()).toContainText("the selection");

      await instruction().fill("Shout");
      await instruction().press("Enter");

      await expect(instructions()).toContainText("WIPE EVERY RIM. (Shout)");
      await expect.poll(stored).toContain("# Plating\n\nWIPE EVERY RIM. (Shout)\n");

      await ask().getByRole("button", { name: "Undo", exact: true }).click();

      await expect(instructions()).toContainText("Wipe every rim.");
      await expect.poll(stored).toContain("# Plating\n\nWipe every rim.\n");

      await window.getByRole("button", { name: "Add from skills.sh", exact: true }).first().click();
      const palette = window.getByRole("dialog", { name: "Add from skills.sh" });
      const search = palette.getByRole("combobox", { name: "Search skills.sh" });
      const options = palette.getByRole("option");

      await expect(search).toBeFocused();
      await expect(palette).toContainText("Type at least 2 characters to search skills.sh");

      await search.fill("recipe");

      await expect(options.first()).toContainText("recipe-000");
      await expect(options.first()).toHaveAttribute("aria-setsize", "300");
      await expect(palette.getByRole("status")).toContainText("300 skills");
      await expect.poll(() => options.count()).toBeLessThan(60);

      for (let step = 0; step < 40; step += 1) await search.press("ArrowDown");

      const active = palette.locator('[role="option"][aria-selected="true"]');

      await expect(active).toContainText("recipe-040");
      await expect(active).toBeInViewport();
      await expect(options.filter({ hasText: "recipe-000" })).toHaveCount(0);

      await search.press("Enter");

      await expect(palette).toHaveCount(0);
      await expect(window.getByText("Installed recipe-040")).toBeVisible();
      await expect(editor().getByRole("heading", { name: "recipe-040", level: 2 })).toBeVisible();
      await expect(editor()).toContainText("skills.sh · acme/pantry");
      await expect(editor()).toContainText("read-only here");
      await expect(instructions()).toHaveAttribute("contenteditable", "false");
      await expect(instructions()).toContainText("Version 1");
      await expect(editor().getByRole("button", { name: "Ask AI" })).toHaveCount(0);
      await expect(fromSkillsSh().getByRole("button", { name: /^recipe-040/ })).toBeVisible();
      await expect
        .poll(() => readFile(path.join(skillsDirectory, "recipe-040", "SKILL.md"), "utf8"))
        .toContain("description: Installed from acme/pantry");

      await window.getByRole("button", { name: "Add from skills.sh", exact: true }).first().click();
      await search.fill("recipe-040");

      await expect(options).toHaveCount(1);
      await expect(options.first()).toContainText("Installed · Open");

      await search.press("Escape");

      await expect(palette).toHaveCount(0);
      expect(skillsSh.queries).toEqual(["recipe", "recipe-040"]);

      await window.getByRole("link", { name: "Chef home", exact: true }).click();
      const form = window.getByRole("form", { name: "New mission", exact: true });
      const prompt = form.getByLabel("Prompt", { exact: true });

      await expect(form.getByRole("button", { name: /^Model: Fixture Lab/ })).toBeVisible();

      await prompt.pressSequentially("/plate");

      await expect(
        window
          .getByRole("listbox", { name: "Skills and actions" })
          .getByRole("option", { name: /plate-check/ }),
      ).toBeVisible();

      await prompt.press("Escape");
      await window.getByRole("link", { name: "Skills", exact: true }).click();
      await yours()
        .getByRole("button", { name: /^plate-check/ })
        .click();

      await editor().getByRole("button", { name: "Delete plate-check", exact: true }).click();
      await window
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete", exact: true })
        .click();

      await expect(yours()).toHaveCount(0);
      await expect(window.getByText("Create one to teach Pi your way of working.")).toBeVisible();
      await expect(access(path.dirname(skillFile))).rejects.toThrow();

      await desktop.screenshot(test.info().outputPath("skills-page.png"));
    });
  } finally {
    skillsSh.server.close();
  }
});
