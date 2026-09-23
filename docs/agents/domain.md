# Domain Docs

## Layout

This repository uses a single-context layout:

- `CONTEXT.md` at the repository root: domain vocabulary.
- `docs/adr/`: architectural decision records.

## Before exploring

Read root `CONTEXT.md` and ADRs relevant to the area being explored.

If these files or directories do not exist, proceed silently. Do not flag their absence or suggest creating them upfront. `/domain-modeling` creates them lazily when terms or decisions are resolved.

## Use the glossary's vocabulary

Use the terms defined in `CONTEXT.md` when naming domain concepts in issue titles, refactor proposals, hypotheses, and tests. Avoid synonyms the glossary explicitly excludes.

If a needed concept is missing, reconsider whether it belongs to the domain or note the gap for `/domain-modeling`.

## Flag ADR conflicts

If a proposal contradicts an existing ADR, identify the ADR and explain why reopening the decision is warranted rather than silently overriding it.
