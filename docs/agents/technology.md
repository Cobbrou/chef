# Technology

Read before touching the toolchain, daemon, protocol, persistence, processes, agents, or logs. See [Architecture](architecture.md) for ownership.

## Stack

| Concern           | Choice                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Tooling           | TypeScript strict, Bun, Turborepo, Oxlint (oxslop, `@shadcn/lint`), Oxfmt                      |
| Desktop           | Electron, electron-vite, `@electron/packager`                                                  |
| Renderer          | React, Vite, TanStack Router, Tailwind CSS v4, shadcn/ui on Base UI, vendored AgentUI, Zustand |
| Panels and review | `react-resizable-panels`, xterm.js, `@pierre/diffs`                                            |
| Core              | Effect, Effect Schema                                                                          |
| Daemon            | Node.js, `node-pty`                                                                            |
| Storage           | SQLite via `@effect/sql`                                                                       |
| Logging           | evlog                                                                                          |
| Local tools       | `git`, `gh`, `glab`, `tea`, `fj` CLIs with their own auth                                      |
| Agents            | Installed CLI driven by its official SDK (`@anthropic-ai/claude-agent-sdk`)                    |
| Tests             | Playwright on Electron, e2e agentic suite, Bun test, Storybook + Vitest                        |

Add a library only for a real need.

## Rules

- Effect Schema is the single source of truth for data crossing protocol and storage; derive TS types from it and decode at boundaries.
- The daemon is authoritative and outlives the window. Cancellation and cleanup must reach child processes.
- Every harness implements the same launch/events/stop contract; the renderer never sees native agent formats.
- Persist events before or with publishing them; a live stream is not history.
- One structured evlog event per operation. Never log tokens, secrets, private prompts, or raw sensitive output.
- No SDK or secret in the renderer; reuse installed CLI auth.

## Runtime notes

- Dev data lives in `.chef-dev/` at the checkout root, or `CHEF_DATA_DIR` for isolated runs.
- The packaged daemon runs on system Node outside ASAR; native modules (`better-sqlite3`, `node-pty`) target that Node ABI, not Electron's.
