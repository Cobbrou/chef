import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { constants } from "node:fs";
import { access, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { test, expect } from "@playwright/test";
import { Schema } from "effect";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";

interface DesktopFixture {
  directory: string;
  dataDirectory: string;
  launch(environment?: Record<string, string>): Promise<Page>;
  close(): Promise<void>;
  stopDaemon(): Promise<void>;
}

function isErrno(cause: unknown): cause is NodeJS.ErrnoException {
  return cause instanceof Error && Object.hasOwn(cause, "code");
}

function killIfRunning(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if (!(isErrno(error) && error.code === "ESRCH")) throw error;
  }
}

async function withDesktop(run: (fixture: DesktopFixture) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(path.join(tmpdir(), "chef-projects-e2e-"));
  const dataDirectory = path.join(directory, "data");
  const packageName = `Chef-${process.platform}-${process.arch}`;
  const packageDirectory = path.join(directory, packageName);
  const executable =
    process.platform === "darwin"
      ? path.join("Chef.app", "Contents", "MacOS", "Chef")
      : process.platform === "win32"
        ? "Chef.exe"
        : "Chef";

  let app: ElectronApplication | undefined;
  const stopDaemon = async () => {
    const lock = await readFile(path.join(dataDirectory, "daemon.lock"), "utf8").catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      },
    );

    if (lock === undefined) return;
    const pid = Number(lock);

    if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid)
      throw new Error("Invalid fixture daemon PID");

    try {
      process.kill(pid, "SIGTERM");
    } catch (error) {
      if (!(isErrno(error) && error.code === "ESRCH")) throw error;
    }

    await expect
      .poll(() => {
        try {
          process.kill(pid, 0);

          return false;
        } catch (error) {
          if (isErrno(error) && error.code === "ESRCH") return true;
          throw error;
        }
      })
      .toBe(true);
  };

  try {
    await mkdir(dataDirectory);
    await cp(path.join(process.cwd(), "out", packageName), packageDirectory, {
      recursive: true,
      verbatimSymlinks: true,
    });

    await run({
      directory,
      dataDirectory,
      launch: async (environment = {}) => {
        const env: Record<string, string> = {};

        for (const [key, value] of Object.entries({ ...process.env, ...environment })) {
          if (value !== undefined) env[key] = value;
        }

        env.CHEF_DATA_DIR = dataDirectory;

        delete env.ELECTRON_RENDERER_URL;
        delete env.ELECTRON_RUN_AS_NODE;
        delete env.NODE_PATH;
        delete env.NODE_OPTIONS;
        app = await electron.launch({
          executablePath: path.join(packageDirectory, executable),
          args: [`--user-data-dir=${path.join(dataDirectory, "profile")}`],
          cwd: packageDirectory,
          env,
        });

        const window = await app.firstWindow();

        await expect(window.locator("#main-content")).toHaveAttribute("aria-busy", "false");

        return window;
      },
      close: async () => {
        if (!app) throw new Error("Desktop is not running");
        const exited = once(app.process(), "exit");
        await app.evaluate(({ BrowserWindow }) => {
          setImmediate(() => BrowserWindow.getAllWindows().forEach((window) => window.close()));
        });

        const [code, signal] = await exited;

        expect(code).toBe(0);
        expect(signal).toBeNull();

        app = undefined;
      },
      stopDaemon,
    });
  } finally {
    try {
      const child = app?.process();

      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = once(child, "exit");
        child.kill("SIGKILL");
        await exited;
      }
    } finally {
      try {
        await stopDaemon();
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    }
  }
}

function initializeRepository(directory: string): void {
  execFileSync("git", ["init", "--initial-branch=main", directory]);
}

test("legacy Project migrates its repository without changing name, identity or saved destination", async () => {
  await withDesktop(async (desktop) => {
    const name = `legacy-${"long-name-".repeat(14)}`;
    const repository = path.join(desktop.directory, name);
    const projectId = "8df477b4-1ab7-4a90-9cf3-df821db8d584";
    initializeRepository(repository);
    // This is the previously shipped on-disk format, not a query against the implementation under test.
    execFileSync(process.execPath, [
      "--input-type=module",
      "-e",
      `
      import { DatabaseSync } from 'node:sqlite';
      const [filename, id, name, repository] = process.argv.slice(1);
      const db = new DatabaseSync(filename);
      db.exec('CREATE TABLE machine(singleton INTEGER PRIMARY KEY, id TEXT NOT NULL); CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, repository_path TEXT NOT NULL, git_directory TEXT NOT NULL); CREATE UNIQUE INDEX projects_git_directory ON projects(git_directory); CREATE TABLE navigation(singleton INTEGER PRIMARY KEY, project_id TEXT REFERENCES projects(id));');
      db.prepare('INSERT INTO machine VALUES (1, ?)').run('legacy-machine');
      db.prepare('INSERT INTO projects VALUES (?, ?, ?, ?)').run(id, name, repository, repository + '/.git');
      db.prepare('INSERT INTO navigation VALUES (1, ?)').run(id);
      db.close();
    `,
      path.join(desktop.dataDirectory, "chef.sqlite"),
      projectId,
      name,
      repository,
    ]);

    let window = await desktop.launch();

    await expect(window).toHaveURL(new RegExp(`#/settings/projects/${projectId}$`));
    await expect(window.getByRole("heading", { name, exact: true, level: 1 })).toBeVisible();
    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(repository, { exact: true }),
    ).toBeVisible();

    await window.getByRole("link", { name: "General", exact: true }).click();

    await expect(window.getByTestId("machine-id")).toHaveText("legacy-machine");

    await desktop.close();
    await desktop.stopDaemon();
    window = await desktop.launch();

    await expect(window).toHaveURL(new RegExp(`#/settings/projects/${projectId}$`));
    await expect(window.getByRole("heading", { name, exact: true, level: 1 })).toBeVisible();
    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(repository, { exact: true }),
    ).toBeVisible();
  });
});

async function createLocalProject(window: Page, name: string, repository: string): Promise<void> {
  await window.evaluate(() => {
    location.hash = "/settings/projects";
  });

  await window.getByRole("button", { name: "New project", exact: true }).click();
  const drawer = window.getByRole("dialog", { name: "Add project", exact: true });
  await drawer.getByRole("button", { name: "Local", exact: true }).click();
  await drawer.getByLabel("Project name").fill(name);
  await drawer.getByLabel("Git repository path").fill(repository);
  await drawer.getByRole("button", { name: "Create project", exact: true }).click();
}

async function attachLocalRepository(window: Page, repository: string): Promise<void> {
  await window.getByRole("button", { name: "Add repository", exact: true }).click();
  const drawer = window.getByRole("dialog", { name: "Edit project", exact: true });
  await drawer.getByRole("button", { name: "Local", exact: true }).click();
  await drawer.getByLabel("Git repository path").fill(repository);
  await drawer.getByRole("button", { name: "Attach repository", exact: true }).click();

  await expect(drawer).toBeHidden();
}

test("local Projects retain renamed groups and multiple repositories without moving shared repositories", async () => {
  await withDesktop(async (desktop) => {
    const frontend = path.join(desktop.directory, "frontend");
    const backend = path.join(desktop.directory, "backend");
    const bare = path.join(desktop.directory, "bare.git");
    initializeRepository(frontend);
    initializeRepository(backend);
    await mkdir(path.join(frontend, "src"));
    execFileSync("git", ["init", "--bare", bare]);
    let window = await desktop.launch();

    for (const invalidPath of [
      path.join(desktop.directory, "missing"),
      desktop.directory,
      bare,
      path.join(frontend, ".git"),
    ]) {
      await createLocalProject(window, "Invalid group", invalidPath);
      const drawer = window.getByRole("dialog", { name: "Add project", exact: true });

      await expect(drawer.getByRole("alert")).toBeVisible();
      await expect(drawer.getByLabel("Git repository path")).toBeFocused();

      await drawer.getByRole("button", { name: "Close", exact: true }).click();
      await window.reload();

      await expect(window.getByRole("heading", { name: "No projects yet" })).toBeVisible();
    }

    await createLocalProject(window, "Product", frontend);

    await expect(
      window.getByRole("heading", { name: "Product", level: 1, exact: true }),
    ).toBeVisible();

    const projectUrl = window.url();
    await attachLocalRepository(window, backend);
    await attachLocalRepository(window, path.join(frontend, "src"));
    let repositories = window.getByRole("list", { name: "Project repositories" });

    await expect(repositories.getByRole("listitem")).toHaveCount(2);
    await expect(repositories.getByText(frontend, { exact: true })).toBeVisible();
    await expect(repositories.getByText(backend, { exact: true })).toBeVisible();

    await window.getByRole("button", { name: "Edit project", exact: true }).click();
    const edit = window.getByRole("dialog", { name: "Edit project", exact: true });
    await edit.getByLabel("Project name").fill("Product renamed");
    await edit.getByRole("button", { name: "Save name", exact: true }).click();

    await expect(edit).toBeHidden();
    await expect(
      window.getByRole("heading", { name: "Product renamed", level: 1, exact: true }),
    ).toBeVisible();

    await expect(window).toHaveURL(projectUrl);

    await createLocalProject(window, "Other group", frontend);

    await expect(
      window.getByRole("heading", { name: "Other group", level: 1, exact: true }),
    ).toBeVisible();

    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(frontend, { exact: true }),
    ).toBeVisible();

    await window.getByRole("link", { name: "Projects", exact: true }).click();
    await window
      .getByRole("list", { name: "Projects" })
      .getByRole("link", { name: "Product renamed", exact: true })
      .click();

    await expect(
      window.getByRole("list", { name: "Project repositories" }).getByRole("listitem"),
    ).toHaveCount(2);

    await desktop.close();
    await desktop.stopDaemon();
    window = await desktop.launch();

    await expect(window).toHaveURL(projectUrl);
    await expect(
      window.getByRole("heading", { name: "Product renamed", level: 1, exact: true }),
    ).toBeVisible();

    repositories = window.getByRole("list", { name: "Project repositories" });

    await expect(repositories.getByRole("listitem")).toHaveCount(2);
    await expect(repositories.getByText(frontend, { exact: true })).toBeVisible();
    await expect(repositories.getByText(backend, { exact: true })).toBeVisible();

    await window.getByRole("link", { name: "Projects", exact: true }).click();
    await window
      .getByRole("list", { name: "Projects" })
      .getByRole("link", { name: "Other group", exact: true })
      .click();

    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(frontend, { exact: true }),
    ).toBeVisible();
  });
});

test("Git drawer clones a local remote into a fresh directory and never overwrites existing files", async () => {
  await withDesktop(async (desktop) => {
    const source = path.join(desktop.directory, "source");
    const destination = path.join(desktop.directory, "checkouts");
    initializeRepository(source);
    await writeFile(path.join(source, "README.txt"), "Local clone fixture\n");
    execFileSync("git", ["-C", source, "add", "README.txt"]);
    execFileSync("git", [
      "-C",
      source,
      "-c",
      "user.name=Chef test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-m",
      "Fixture",
    ]);

    await mkdir(path.join(destination, "occupied"), { recursive: true });
    await writeFile(path.join(destination, "occupied", "keep.txt"), "Do not replace\n");
    const window = await desktop.launch();
    await window.getByRole("button", { name: "Add project", exact: true }).click();
    let drawer = window.getByRole("dialog", { name: "Add project", exact: true });
    await drawer.getByRole("button", { name: "Git", exact: true }).click();
    await drawer.getByRole("button", { name: "Git URL", exact: true }).click();
    await drawer.getByLabel("Project name").fill("Cloned product");
    await drawer.getByLabel("Git repository URL").fill(pathToFileURL(source).href);
    await drawer.getByLabel("Parent folder").fill(destination);
    await drawer.getByLabel("Folder name").fill("occupied");
    await drawer.getByRole("button", { name: "Create project", exact: true }).click();

    await expect(drawer.getByRole("alert")).toBeVisible();
    expect(await readFile(path.join(destination, "occupied", "keep.txt"), "utf8")).toBe(
      "Do not replace\n",
    );

    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await window.reload();

    await expect(window.getByRole("heading", { name: "No projects yet" })).toBeVisible();

    await window.getByRole("button", { name: "Add project", exact: true }).click();
    drawer = window.getByRole("dialog", { name: "Add project", exact: true });
    await drawer.getByRole("button", { name: "Git", exact: true }).click();
    await drawer.getByRole("button", { name: "Git URL", exact: true }).click();
    await drawer.getByLabel("Project name").fill("Cloned product");
    await drawer
      .getByLabel("Git repository URL")
      .fill(pathToFileURL(path.join(desktop.directory, "missing.git")).href);

    await drawer.getByLabel("Parent folder").fill(destination);
    await drawer.getByLabel("Folder name").fill("checkout");
    await drawer.getByRole("button", { name: "Create project", exact: true }).click();

    await expect(drawer.getByRole("alert")).toBeVisible();
    await expect(access(path.join(destination, "checkout"))).rejects.toMatchObject({
      code: "ENOENT",
    });

    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await window.reload();

    await expect(window.getByRole("heading", { name: "No projects yet" })).toBeVisible();

    await window.getByRole("button", { name: "Add project", exact: true }).click();
    drawer = window.getByRole("dialog", { name: "Add project", exact: true });
    await drawer.getByRole("button", { name: "Git", exact: true }).click();
    await drawer.getByRole("button", { name: "Git URL", exact: true }).click();
    await drawer.getByLabel("Project name").fill("Cloned product");
    await drawer.getByLabel("Parent folder").fill(destination);
    await drawer.getByLabel("Folder name").fill("checkout");
    await drawer.getByLabel("Git repository URL").fill(pathToFileURL(source).href);
    await drawer.getByRole("button", { name: "Create project", exact: true }).click();

    await expect(drawer).toBeHidden();
    await expect(
      window.getByRole("heading", { name: "Cloned product", level: 1, exact: true }),
    ).toBeVisible();

    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(path.join(destination, "checkout"), { exact: true }),
    ).toBeVisible();

    expect(await readFile(path.join(destination, "checkout", "README.txt"), "utf8")).toBe(
      "Local clone fixture\n",
    );

    expect(
      execFileSync(
        "git",
        ["-C", path.join(destination, "checkout"), "symbolic-ref", "--short", "HEAD"],
        { encoding: "utf8" },
      ).trim(),
    ).toBe("main");
  });
});

test("daemon shutdown finishes active clone cleanup before releasing its lock", async () => {
  test.skip(process.platform !== "linux", "Observes real Git process groups with Linux ps");
  await withDesktop(async (desktop) => {
    const source = path.join(desktop.directory, "source");
    const destination = path.join(desktop.directory, "checkout");
    const lock = path.join(desktop.dataDirectory, "daemon.lock");
    initializeRepository(source);
    await writeFile(path.join(source, "README.txt"), "Recovered clone\n");
    execFileSync("git", ["-C", source, "add", "README.txt"]);
    execFileSync("git", [
      "-C",
      source,
      "-c",
      "user.name=Chef test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-m",
      "Fixture",
    ]);

    // A real HTTP connection holds Git at its external boundary; no CLI output is substituted.
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }))(
      server.address(),
    );

    let daemonPid: number | undefined;
    let cloneGroupId: number | undefined;
    const processes = () =>
      execFileSync("ps", ["-eo", "pid=,ppid=,pgid=,stat=,args="], { encoding: "utf8" })
        .split("\n")
        .flatMap((line) => {
          const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);

          return match
            ? [
                {
                  pid: Number(match[1]),
                  parentId: Number(match[2]),
                  groupId: Number(match[3]),
                  state: match[4] ?? "",
                  command: match[5] ?? "",
                },
              ]
            : [];
        });

    try {
      let window = await desktop.launch();
      daemonPid = Number(await readFile(lock, "utf8"));
      await window.getByRole("button", { name: "Add project", exact: true }).click();
      let drawer = window.getByRole("dialog", { name: "Add project", exact: true });
      await drawer.getByRole("button", { name: "Git", exact: true }).click();
      await drawer.getByRole("button", { name: "Git URL", exact: true }).click();
      await drawer.getByLabel("Project name").fill("Interrupted clone");
      await drawer.getByLabel("Git repository URL").fill(`http://127.0.0.1:${port}/repository.git`);

      await drawer.getByLabel("Parent folder").fill(desktop.directory);
      await drawer.getByLabel("Folder name").fill("checkout");
      await Promise.all([
        once(server, "request", { signal: AbortSignal.timeout(10_000) }),
        drawer.getByRole("button", { name: "Create project", exact: true }).click(),
      ]);

      const clone = processes().find((child) => child.parentId === daemonPid);

      if (!clone || clone.groupId !== clone.pid)
        throw new Error("Expected the daemon's real isolated Git clone process");

      cloneGroupId = clone.groupId;
      process.kill(daemonPid, "SIGTERM");

      await expect
        .poll(() =>
          access(lock).then(
            () => false,
            (error: NodeJS.ErrnoException) => {
              if (error.code === "ENOENT") return true;
              throw error;
            },
          ),
        )
        .toBe(true);

      expect(
        processes().filter(
          (child) => child.groupId === cloneGroupId && !child.state.startsWith("Z"),
        ),
      ).toEqual([]);

      await expect(access(destination)).rejects.toMatchObject({ code: "ENOENT" });
      await expect.poll(() => processes().some((child) => child.pid === daemonPid)).toBe(false);

      daemonPid = undefined;
      cloneGroupId = undefined;
      await desktop.close();
      window = await desktop.launch();

      await expect(window.getByRole("heading", { name: "No projects yet" })).toBeVisible();

      await window.getByRole("button", { name: "Add project", exact: true }).click();
      drawer = window.getByRole("dialog", { name: "Add project", exact: true });
      await drawer.getByRole("button", { name: "Git", exact: true }).click();
      await drawer.getByRole("button", { name: "Git URL", exact: true }).click();
      await drawer.getByLabel("Project name").fill("Recovered project");
      await drawer.getByLabel("Git repository URL").fill(pathToFileURL(source).href);
      await drawer.getByLabel("Parent folder").fill(desktop.directory);
      await drawer.getByLabel("Folder name").fill("checkout");
      await drawer.getByRole("button", { name: "Create project", exact: true }).click();

      await expect(
        window.getByRole("heading", { name: "Recovered project", level: 1, exact: true }),
      ).toBeVisible();

      expect(await readFile(path.join(destination, "README.txt"), "utf8")).toBe(
        "Recovered clone\n",
      );
    } finally {
      for (const pid of [cloneGroupId === undefined ? undefined : -cloneGroupId, daemonPid]) {
        if (pid !== undefined) killIfRunning(pid);
      }

      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});

test("Settings probes genuine available and missing tools without depending on user forge accounts", async () => {
  await withDesktop(async (desktop) => {
    const binaries = path.join(desktop.directory, "bin");
    await mkdir(binaries);
    let git: string | undefined;

    for (const directory of (process.env.PATH ?? "").split(path.delimiter)) {
      const candidate = path.join(directory, process.platform === "win32" ? "git.exe" : "git");

      try {
        await access(candidate, constants.X_OK);
        git = candidate;

        break;
      } catch {}
    }

    if (!git) throw new Error("The desktop test requires a real Git executable");
    await symlink(git, path.join(binaries, "git"));
    const window = await desktop.launch({ PATH: binaries, CHEF_NODE_EXECUTABLE: process.execPath });
    await window.getByRole("link", { name: "Settings", exact: true }).click();
    await window.getByRole("link", { name: "Tools", exact: true }).click();

    await expect(
      window
        .getByRole("article", { name: "git", exact: true })
        .getByText("Installed", { exact: true }),
    ).toBeVisible();

    for (const tool of ["gh", "glab", "codex", "claude", "opencode"]) {
      await expect(
        window
          .getByRole("article", { name: tool, exact: true })
          .getByText("Not installed", { exact: true }),
      ).toBeVisible();
    }

    await rm(path.join(binaries, "git"));
    await window.getByRole("button", { name: "Refresh tools", exact: true }).click();

    await expect(
      window
        .getByRole("article", { name: "git", exact: true })
        .getByText("Not installed", { exact: true }),
    ).toBeVisible();

    await symlink(git, path.join(binaries, "git"));
    await window.getByRole("button", { name: "Refresh tools", exact: true }).click();

    await expect(
      window
        .getByRole("article", { name: "git", exact: true })
        .getByText("Installed", { exact: true }),
    ).toBeVisible();
  });
});

test("background Project creations return their own identity without replacing the selected destination", async () => {
  await withDesktop(async (desktop) => {
    let window = await desktop.launch();
    await window.getByRole("button", { name: "Add project", exact: true }).click();
    const drawer = window.getByRole("dialog", { name: "Add project", exact: true });
    await drawer.getByRole("button", { name: "New project", exact: true }).click();
    await drawer.getByLabel("Project name").fill("Current work");
    await drawer.getByRole("button", { name: "Create project", exact: true }).click();

    await expect(
      window.getByRole("heading", { name: "Current work", level: 1, exact: true }),
    ).toBeVisible();

    const currentUrl = window.url();
    // The real bridge lets background completion race without coupling this check to clone timing.
    const created = await window.evaluate(async () =>
      Promise.all(
        ["Background A", "Background B"].map((name) =>
          globalThis.window.chef.request({ type: "create-project", name, source: null }),
        ),
      ),
    );

    for (const [index, response] of created.entries()) {
      expect(response.type).toBe("project-created");

      if (response.type !== "project-created")
        throw new Error("Expected an explicit created Project identity");

      expect(
        response.snapshot.projects.find((project) => project.id === response.projectId)?.name,
      ).toBe(index === 0 ? "Background A" : "Background B");
    }

    expect(
      created[0]?.type === "project-created" &&
        created[1]?.type === "project-created" &&
        created[0].projectId !== created[1].projectId,
    ).toBe(true);

    await expect(window).toHaveURL(currentUrl);

    await desktop.close();
    window = await desktop.launch();

    await expect(window).toHaveURL(currentUrl);
    await expect(
      window.getByRole("heading", { name: "Current work", level: 1, exact: true }),
    ).toBeVisible();

    await window.getByRole("link", { name: "Projects", exact: true }).click();
    const projects = window.getByRole("list", { name: "Projects" });

    await expect(projects.getByRole("link", { name: "Background A", exact: true })).toBeVisible();
    await expect(projects.getByRole("link", { name: "Background B", exact: true })).toBeVisible();
  });
});
