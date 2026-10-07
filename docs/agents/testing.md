# Testing

Read before changing behavior, fixing a regression, or writing verification.

## Seams

| Change                  | Seam                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Product behavior        | Playwright on the packaged desktop (`apps/desktop/tests`) → real daemon → Git/PTY/harness → temp SQLite    |
| Agent-driven journeys   | `apps/e2e` via `bun run test:agentic`; tag `{ tags: ["agent"] }`, back with a deterministic assertion      |
| UI primitives           | `@chef/ui` Storybook `play` functions in Chromium; see the [UI package guide](../../packages/ui/README.md) |
| Isolated hard edge case | Bun test on its public boundary                                                                            |

## Rules

- Assert visible, durable outcomes: branch, worktree, terminal output, diff, restore after restart, processes stopped. Not classes, file shapes, or Effect internals.
- Use a controlled harness when real agent CLIs need network or billing; keep daemon, protocol, and SDK real. Controlled runs are not proof of real AI; smoke-test the installed CLI separately and say what was not exercised.
- Isolate everything: temp repos, temp `CHEF_DATA_DIR`, isolated CLI config. Never touch user repos, data, or accounts; never write to a real forge.
- Deterministic: no fixed sleeps, no external network. Stop owned processes before deleting files.
- No tests that only assert field copies or mock wiring.
- UI changes: check the real screen for keyboard/focus, empty, error, reconnect, and resize states.
- Read Playwright traces before adding retries.

## Checks

`bun run lint` (imports, Steiger, Oxlint), `bun run format`, `bun run typecheck`. Docs-only changes need no app tests.
