---
name: verify-chef
description: Drive the packaged Chef desktop app (Electron + daemon) the way a user does, through Playwright on Electron, and capture evidence. Use before every commit that changes behavior, to prove the acceptance flows of a Linear CHE issue, or when a Chef screen, daemon command, or persisted state must be shown working.
---

# Verify Chef

Chef's user surface is the packaged desktop app: the Electron window, the daemon it starts, and the Git repos, PTYs and SQLite it touches. Proof means driving that app through `apps/desktop/tests/desktop-fixture.ts` (`withDesktop`), the same harness the e2e suite uses. Nothing here is a mock of Chef; only model providers and forges are controlled.

All commands run from the repository root. Helpers live in `docs/verification/scripts/`.

## Where the flows come from

The acceptance flows to drive are in the spec of the Linear issue (team CHE), not in this repository. Read the issue with the Linear MCP (`get_issue`, plus `list_comments` for spec changes) and list its flows.

- Drive every flow the spec lists, not a convenient subset. A flow that cannot run (missing precondition, needs network or billing) is reported as not proven, with the reason. Never weaken a flow so it passes.
- Each flow becomes a Playwright spec in `apps/desktop/tests/<feature>.e2e.ts` in the feature's PR, following [Testing](../agents/testing.md). The spec is the durable proof; this skill runs it and keeps the evidence.
- Report per flow: flow name, spec and test title, pass or fail, evidence path, and what was not exercised.

## Launch

1. Install and package once per change. The fixture copies `apps/desktop/out/Chef-<platform>-<arch>`; it never runs sources directly.

   ```bash
   bun install
   (cd apps/desktop && bunx playwright install ffmpeg)
   bun run package:desktop
   ```

   `drive.sh` records video, and Playwright needs its own ffmpeg for that. Without it, `desktop.launch()` hangs until the test times out instead of failing.

   Repackage after every source change: a stale package proves old code. `doctor.sh` detects it.

2. Each test launches its own instance. `withDesktop` creates `$TMPDIR/chef-projects-e2e-*`, copies the package there, and starts Chef with an empty `CHEF_DATA_DIR`, `CHEF_PROJECTS_DIR`, `HOME`, XDG dirs, `GH_CONFIG_DIR` and `GLAB_CONFIG_DIR` inside it. Provider keys and forge tokens are stripped from the environment. The daemon creates and migrates `chef.sqlite` on first start.

3. Ready means usable: `desktop.launch()` resolves only after `#main-content` has `aria-busy="false"`. On a slow host the first launch takes about 20 seconds.

Teardown is part of `withDesktop`: it closes the window, stops the daemon from `data/daemon.lock`, and deletes the temp directory. Instances are isolated, so several fixtures can run on one machine. `drive.sh` still runs one Playwright invocation at a time (the suite uses `workers: 1`).

## Doctor

```bash
docs/verification/scripts/doctor.sh
```

Read-only. It checks bun, Node ≥ 22.19 (older Node disables Pi), git, a display or `xvfb-run` on Linux, Playwright's ffmpeg, that the package exists and is newer than `apps/desktop/src`, `apps/daemon/src` and `packages/`, that `better-sqlite3` and `node-pty` load on system Node, and that no fixture directory is stranded. Run it first, and again whenever something looks off. Exit code 1 names the blocking problem and its fix.

## Drive

```bash
docs/verification/scripts/drive.sh <spec filter> [playwright args...]
docs/verification/scripts/drive.sh projects.e2e.ts -g "local Projects retain"
```

`drive.sh` runs `playwright test` from `apps/desktop` with the repo config, under `xvfb-run` when Linux has no `DISPLAY`. It refuses to start while another `drive.sh` runs.

Recipe for a flow:

- Wrap the flow in `withDesktop(async (desktop) => { ... })`. Create repos inside `desktop.directory` (`git init --initial-branch=main`). Never point Chef at a real checkout or account.
- Flows that need an agent use `withPiDesktop` and `choosePi` from `apps/desktop/tests/pi-fixture.ts`: a local model server ("Fixture Lab", model "Fixture Opus") behind the real daemon, protocol and Pi SDK. It proves Chef's behavior, not a real model; say so in the report.
- Select by role and accessible name, as the suite does. Never by CSS class, coordinates or tab order. Handles that exist today:

  | Area                 | Handles                                                                                                                                                                                                                                                                                                        |
  | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Navigation           | `navigation "Main"`, `link "Settings"`, `link "Projects"`, `link "New mission"`, `link "Drafts"`, `link "Appearance"`                                                                                                                                                                                          |
  | Projects             | `button "New project"`, `dialog "Add project"`, `group "Repository source"` → `button "Local"` / `"URL"`, `label "Repository path"`, `label "Git URL"`, `button "Add"`, `label "Project name"`, `button "Create project"`, `list "Project repositories"`, `button "Edit project"`, `button "Add repository"`   |
  | Missions and threads | `form "New mission"`, `combobox "Project"`, `label "Prompt"`, `button "Start thread"`, `region "Mission thread"`, `region "Thread transcript"`, `article "You message"`, `article "Pi message"`, `form "Send message"`, `label "Message"`, `button "Send message"`, `button "Stop agent"`, `button /^Model: /` |
  | Approvals            | `region "Agent approval"`, `button "Allow once"`, `button "Deny"`                                                                                                                                                                                                                                              |
  | Terminals            | `button "Add Terminal tab"`, `region "Terminal"`, `region "Terminal 1 pane"`, `textbox "Terminal input"`, `button "Add pane"`                                                                                                                                                                                  |
  | Feedback             | `role "status"`, `role "alert"`                                                                                                                                                                                                                                                                                |

  Read the screen's source in `apps/desktop/src/renderer/pages/` for handles not listed here.

- Restart proof: `await desktop.close(); await desktop.stopDaemon(); window = await desktop.launch();`. Chef reopens the last destination, so assert the URL and content instead of navigating back.
- Daemon state without the UI, for setup or assertions only: `window.evaluate(() => window.chef.request({ type: "snapshot" }))`. The user path is still the UI.
- Never add `test.skip`, retries or fixed sleeps to make a flow pass. Use `expect(...).toBeVisible()` and `expect.poll`. If a flow is flaky, find the cause; read the Playwright error context first.

### Worked example: a local Project survives a restart

Flow (as written in a spec): "From Settings → Projects, a user creates a Project from a local Git repo. The Project page shows its name and repo. After quitting Chef and stopping the daemon, Chef reopens on the same Project with the same repo."

Spec, `apps/desktop/tests/<feature>.e2e.ts`:

```ts
import { execFileSync } from "node:child_process";
import path from "node:path";

import { test, expect } from "@playwright/test";

import { withDesktop } from "./desktop-fixture";

test("a local Project created from Settings survives an app and daemon restart", async () => {
  test.setTimeout(180_000);
  const evidence = process.env.CHEF_VERIFY_EVIDENCE;

  await withDesktop(async (desktop) => {
    const repository = path.join(desktop.directory, "shop");
    execFileSync("git", ["init", "--initial-branch=main", repository]);
    let window = await desktop.launch();

    await window.getByRole("link", { name: "Settings", exact: true }).click();
    await window.getByRole("link", { name: "Projects", exact: true }).click();
    await window.getByRole("button", { name: "New project", exact: true }).click();
    const drawer = window.getByRole("dialog", { name: "Add project", exact: true });

    await drawer
      .getByRole("group", { name: "Repository source" })
      .getByRole("button", { name: "Local", exact: true })
      .click();

    await drawer.getByLabel("Repository path").fill(repository);
    await drawer.getByRole("button", { name: "Add", exact: true }).click();
    await drawer.getByLabel("Project name").fill("Shop");

    if (evidence) await desktop.screenshot(path.join(evidence, "01-add-project.png"));

    await drawer.getByRole("button", { name: "Create project", exact: true }).click();
    const repositories = window.getByRole("list", { name: "Project repositories" });

    await expect(
      window.getByRole("heading", { name: "Shop", level: 1, exact: true }),
    ).toBeVisible();

    await expect(repositories.getByText(repository, { exact: true })).toBeVisible();

    if (evidence) await desktop.screenshot(path.join(evidence, "02-project-created.png"));

    const projectUrl = window.url();

    await desktop.close();
    await desktop.stopDaemon();
    window = await desktop.launch();

    await expect(window).toHaveURL(projectUrl);
    await expect(
      window.getByRole("heading", { name: "Shop", level: 1, exact: true }),
    ).toBeVisible();

    await expect(
      window
        .getByRole("list", { name: "Project repositories" })
        .getByText(repository, { exact: true }),
    ).toBeVisible();

    if (evidence) await desktop.screenshot(path.join(evidence, "03-after-restart.png"));
  });
});
```

Run and report:

```bash
docs/verification/scripts/doctor.sh
docs/verification/scripts/drive.sh <feature>.e2e.ts -g "survives an app and daemon restart"
docs/verification/scripts/cleanup.sh
```

Expected: `1 passed`; `.e2e/verify/<timestamp>/` holds `01-add-project.png`, `02-project-created.png`, `03-after-restart.png` (Project "Shop" with the repo path, after restart), `results.json`, `run.log` and `commit.txt`. The restart half proves the durable side effect: the Project was written to SQLite, not only rendered.

## Evidence

`drive.sh` writes to `.e2e/verify/<timestamp>/` (gitignored), or `$CHEF_VERIFY_EVIDENCE` if set, and prints the path last:

| File            | Content                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `commit.txt`    | `HEAD` and `git status --short` of the driven checkout                                                 |
| `run.log`       | Playwright list output                                                                                 |
| `results.json`  | Playwright JSON report, one entry per test                                                             |
| `test-results/` | Error context for failed tests                                                                         |
| `video/`        | Window recording (`CHEF_E2E_VIDEO_DIR`)                                                                |
| `*.png`         | Screenshots the spec takes with `desktop.screenshot(path.join(process.env.CHEF_VERIFY_EVIDENCE, ...))` |

Proof standards:

- Drive the real user path: clicks and typing in the window. Protocol requests from `window.chef.request` are allowed for setup and assertions only.
- Capture the action and the resulting state: a screenshot before the decisive click and one of the result, not only the final screen.
- Verify side effects, not only pixels: restart for persistence, `git` in the temp repo for branches and worktrees, terminal output, processes stopped.
- Mocks only where Chef already isolates the external system: the Pi fixture model server, temp `gh`/`glab` config. Say what stayed unexercised (real models, real forges).
- Evidence written inside `desktop.directory` is deleted with the fixture. Write it under `CHEF_VERIFY_EVIDENCE`.

## Cleanup

```bash
docs/verification/scripts/cleanup.sh
```

`withDesktop` cleans up after itself, even when a test fails. `cleanup.sh` is for runs that were killed or timed out: for each `$TMPDIR/chef-projects-e2e-*` it stops only the processes whose command line contains that directory (the stranded daemon and Electron), waits for them to exit, then removes the directory. It never kills by process name and never touches `.e2e/verify/`. It refuses to run while `drive.sh` runs.

## Gotchas

- `node-pty` and `better-sqlite3` build from source when no prebuild matches: `bun install` needs `make` and a C/C++ compiler. Without them, install fails on `node-pty`.
- The packaged daemon runs on system Node, not Electron's. If `doctor.sh` reports that the native modules do not load, repackage with the same Node you test with.
- A test that times out in `desktop.launch()` with an empty `video/` folder means Playwright's ffmpeg is missing. `doctor.sh` checks it.
- The default test timeout is 60 s. A flow with two launches can exceed it on a slow host. Set `test.setTimeout` in the spec; do not add retries.
- A failed `drive.sh` exits with Playwright's code; the evidence is kept either way.
