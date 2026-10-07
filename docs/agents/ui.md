# UI

Read before adding a screen, panel, shared component, or UI state. See [Architecture](architecture.md) for FSD ownership.

## Components

- Build screens in their `pages` slice; extract only on real reuse.
- Start from `@chef/ui` (shadcn on Base UI, preset `b37ZhrPZw`, Tailwind v4). AgentUI is vendored there under `@chef/ui/agentui/*`.
- Use primitives as shipped: no restyling via `className` beyond layout (width, margin, flex). Need a restyle? Rethink the screen. Enforced by `@shadcn/lint`.
- New primitives and stories go in `packages/ui`, following its [guide](../../packages/ui/README.md).
- Prefer `children` and slots over flag-heavy components.

## State ownership

| State                                             | Owner                              |
| ------------------------------------------------- | ---------------------------------- |
| Active screen, IDs, URL params                    | TanStack Router (`validateSearch`) |
| Projects, Threads, Runs, events, Sessions, layout | Daemon; renderer subscribes        |
| Cross-component UI coordination                   | Zustand store in the owning slice  |
| Form fields, menus, focus                         | Local React or Base UI state       |

- Never mirror daemon data in Zustand. Name store actions after transitions; no generic setters.
- Ignore async responses that arrive after the user switched Thread.

## Navigation

- Hash history. Routes hold opaque IDs only, never paths, prompts, or secrets.
- An explicit route wins; otherwise restore the last destination once.

## Interaction

- UI text is English.
- Keyboard navigation, focus order, accessible names on icon buttons, contrast, and target size are required.
- Detaching a view never kills its process; stopping is an explicit action.
- Distinguish empty, reconnecting, and recoverable error states.
