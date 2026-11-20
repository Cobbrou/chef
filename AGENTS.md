# Chef

## Working rules

- Chef is the product. The [initial spec](https://github.com/Romariin/chef-new/issues/1) describes the target; implemented sources and workspace scripts establish what currently works.
- Trace the owning runtime and user-visible path before adding modules. Build one usable vertical slice at a time; introduce packages and UI layers only when they have real consumers.
- Verify changes through the actual surface. UI primitives use the shared package's Storybook stories; use the repository's scripts rather than commands copied from another project.

## Engineering guides

Read the guide matching the change before editing; follow its links only when the change crosses another concern.

**`docs/agents/*.md` are frozen.** NEVER edit, extend, or reformat them — not for features, fixes, refactors, test scenarios, or verification notes. They hold stable technical conventions only, not app behavior; feature behavior belongs in GitHub issues. Only the repository owner changes these guides, on explicit request.

| When working on                                                                    | Read                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------- |
| Module ownership, imports, packages, protocol boundaries, or frontend slices       | [Architecture](docs/agents/architecture.md) |
| Toolchain, TypeScript contracts, Effect, daemon, PTY, persistence, agents, or logs | [Technologies](docs/agents/technology.md)   |
| Desktop screens, components, panels, Zustand, or visible UI behavior               | [UI](docs/agents/ui.md)                     |
| Behavior changes, regressions, test fixtures, or verification                      | [Testing](docs/agents/testing.md)           |

## Verification

Read [`docs/verification/SKILL.md`](docs/verification/SKILL.md) before proving a change, and [`docs/verification/REVIEW.md`](docs/verification/REVIEW.md) before reviewing one.

- Verify every behavior change through `docs/verification/SKILL.md` before committing; report each acceptance flow with its evidence.
- After 3 failed fix rounds on the same problem, stop and escalate with what was tried and the evidence.
- Never skip, retry or add sleeps to silence a flaky test; find the cause.
- A PR never changes its own checks: `REVIEW.md` and `docs/verification/**` change in a separate PR.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `Romariin/chef-new`. Before reading or publishing tickets, read `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage labels. Before triaging issues, read `docs/agents/triage-labels.md`.
