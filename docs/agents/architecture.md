# Architecture

Read before creating a module, moving an interface, or changing imports. The [spec](https://github.com/Romariin/chef-new/issues/1) describes target journeys; sources and configs are authoritative for paths and commands.

## Workspaces

```text
apps/
  desktop/   src/{main,preload,renderer}, tests/   Electron app; renderer is the FSD root
  daemon/    src/                                 Node process: Effect, Git, PTY, Runs, agents
  e2e/       src/, tests/                         agentic e2e suite on the packaged desktop
packages/
  domain/    pure shared concepts and schemas, no I/O
  protocol/  typed commands and events, no transport
  database/  SQLite and migrations, daemon-only
  ui/        shadcn/Base UI primitives, theme, Storybook
```

- No `.ts` at the repo root; root configs are `.mjs`. Code lives under its workspace `src/`, tests next to the workspace they exercise.
- Tool config belongs to its workspace unless it covers the whole monorepo.
- Create directories when a journey needs them, not upfront.

## Runtime boundaries

- **Renderer** renders state and sends intents. No filesystem, Git, PTY, or agent access.
- **Preload** exposes a minimal `contextBridge` API. **Main** owns windows and the daemon connection, no business logic. Keep context isolation and sandbox.
- **Daemon** owns Projects, Threads, Sessions, Runs, processes, and events. Decode protocol messages at every boundary.
- The orchestrator depends on a neutral agent interface; each harness adapter keeps its SDK and native formats private.
- `apps/e2e` imports no workspace and reads only desktop build output.

## Dependencies

- desktop → domain, protocol, ui. daemon → domain, protocol, database. Packages never import apps.
- Import packages through declared `exports` only. No relative cross-workspace paths, `src/` aliases, cycles, or compatibility re-exports.
- `@chef/ui` depends on no app or server runtime and is not an FSD root.

## Feature-Sliced Design (renderer only)

```text
app → pages → widgets → features → entities → shared
```

- A slice imports lower layers only, never a sibling slice.
- `pages`: screens and their own forms/actions. `widgets`: large independent blocks. `features`: actions reused by several screens. `entities`: reusable domain representations. `shared`: protocol client and renderer libs.
- Segments: `ui`, `model`, `api`, `lib`, `config`. No top-level `components`/`hooks`/`utils`.
- Cross-slice imports go through the slice `index.ts`; inside a slice, import relatively.
- Enforced by Steiger and `tooling/check-imports.mjs`. References: [layers](https://feature-sliced.design/docs/reference/layers), [public API](https://feature-sliced.design/docs/reference/public-api).
