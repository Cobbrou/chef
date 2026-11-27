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

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `suiramdev/chef`. Before reading or publishing tickets, read [`.github/triage/issue-tracker.md`](.github/triage/issue-tracker.md).

### Pull requests

- Attach screenshots with `gh pr create --attach <file>`, `gh pr edit --attach` or `gh pr comment --attach` ([Attaching files with GitHub CLI](https://docs.github.com/en/github-cli/github-cli/attaching-files-with-github-cli)). Never commit images or push a branch to host them.

### Triage

Issue types, the Impact and Priority fields, labels and the `Triage` workflow are described in [`.github/triage/triage.md`](.github/triage/triage.md). Before triaging issues, read [`.github/triage/triage-labels.md`](.github/triage/triage-labels.md).
