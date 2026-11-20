# Issue tracker: Linear

Issues and specs live in Linear, workspace `Chef`, team `Chef` (key `CHE`). Use the Linear MCP server for tracker operations. Issue identifiers look like `CHE-123`.

## Conventions

- Create: `save_issue` with `team: "CHE"`, `title`, `description`. Check `list_issues` with a `query` first to avoid duplicates.
- Read: `get_issue` for the body and labels, `list_comments` for the discussion. `get_issue` does not return comments.
- List: `list_issues` with `team: "CHE"`, plus `state`, `label`, or `assignee` filters as needed. Follow `cursor` while `hasNextPage` is true.
- Comment: `save_comment` with `issueId` and `body`.
- Apply or remove labels: `save_issue` with `id` and `addLabels` or `removeLabels`. `labels` replaces the whole set.
- Change status: `save_issue` with `id` and `state`. Statuses are `Backlog`, `Todo`, `In Progress`, `Done`, `Canceled`, `Duplicate`.
- Close: set `state: "Done"`, or `Canceled` with a comment that says why.

Write bodies as real Markdown with literal newlines. Put long agent detail (plans, file lists, logs) in a collapsible `+++ Agent notes` section at the end of the description.

When a skill says "publish to the issue tracker", create a Linear issue in team `CHE`.
When it says "fetch the relevant ticket", read the issue with `get_issue` and `list_comments`.

## Pull requests as a triage surface

**PRs as a request surface: no.**

## Wayfinding operations

Used by `/wayfinder`. The map is a single issue with sub-issues as tickets.

- Map: an issue labelled `wayfinder:map`, holding Notes / Decisions-so-far / Fog.
- Child ticket: create it with `parentId` set to the map issue.
- Ticket labels: `wayfinder:<type>`, where type is `research`, `prototype`, `grilling`, or `task`. Create a missing label once with `save_issue_label` on team `CHE`.
- Blocking: use native relations. Add an edge with `save_issue` on the child and `blockedBy: ["CHE-<blocker>"]`. A ticket is unblocked when every blocker is `Done` or `Canceled`.
- Frontier: inspect the map's open children (`list_issues` with `parentId`) in map order. Skip assigned tickets and tickets with an open blocker. The first remaining ticket wins.
- Claim: `save_issue` with `id` and `assignee: "me"`, the session's first write.
- Resolve: comment with the answer, set the ticket to `Done`, then append a gist and link to the map's Decisions-so-far.
