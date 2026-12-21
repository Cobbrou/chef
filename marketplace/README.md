# Marketplace catalog

`catalog.json` lists what the Marketplace offers. The daemon reads this folder when it starts, so adding or changing an entry needs no code.

| Entry   | Files                                                                   |
| ------- | ----------------------------------------------------------------------- |
| Agent   | Its instructions, in `agents/<slug>.md`                                 |
| Skill   | Its folder, in `skills/<slug>/`, with a `SKILL.md` named after the slug |
| Pack    | `packs/<slug>/skills/<name>/`, with a `LICENSE` and a `NOTICE.md`       |
| Plug-in | None: it ships with Chef, or installs from a Pi package source          |

- Raise `version` whenever an entry or its files change. Installed copies offer the update when their version differs.
- Never reuse a slug. To retire an entry, remove it: installed copies keep working.
- An entry with `upstream` is copied from another repository at a pinned commit. Change the commit, then run `node tooling/marketplace/vendor.mjs <slug>`. Don't edit those files by hand.
- `default: true` installs an entry once, on the first start.
- `apps` is reserved for MCP connections.
