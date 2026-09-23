# Issue tracker: GitHub

Issues and specs live in GitHub Issues for `Romariin/chef-new`. Use the `gh` CLI for tracker operations.

## Conventions

Run commands inside this clone; `gh` infers the repository from its git remote. Outside the clone, specify `--repo Romariin/chef-new`.

- Create: `gh issue create --title "..." --body "..."`
- Read, including labels and comments: `gh issue view <number> --json number,title,body,labels,comments`
- List: `gh issue list --state open --json number,title,body,labels,comments`; add label or state filters as needed.
- Comment: `gh issue comment <number> --body "..."`
- Apply or remove labels: `gh issue edit <number> --add-label "..."` or `--remove-label "..."`
- Close: `gh issue close <number> --comment "..."`

For multiline bodies, use `--body-file <path>`.

When a skill says "publish to the issue tracker", create a GitHub issue.
When it says "fetch the relevant ticket", read the issue with its labels and comments.

## Pull requests as a triage surface

**PRs as a request surface: no.**

## Wayfinding operations

Used by `/wayfinder`. The map is a single issue with child issues as tickets.

- Map: an issue labelled `wayfinder:map`, holding Notes / Decisions-so-far / Fog.
- Child ticket: link it to the map using GitHub sub-issues. If unavailable, add it to a task list in the map body and put `Part of #<map>` at the top of the child body.
- Ticket labels: `wayfinder:<type>`, where type is `research`, `prototype`, `grilling`, or `task`.
- Blocking: use native issue dependencies. Add an edge with `gh api --method POST repos/Romariin/chef-new/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. Obtain the database ID with `gh api repos/Romariin/chef-new/issues/<blocker> --jq .id`; it is not the issue number or node ID.
- If dependencies are unavailable, use `Blocked by: #<n>, #<n>` at the top of the child body. A ticket is unblocked when every blocker is closed.
- Frontier: inspect the map's open children in map order. Skip assigned tickets and tickets with open blockers (`issue_dependencies_summary.blocked_by > 0`, or open issues named in the fallback line). The first remaining ticket wins.
- Claim: `gh issue edit <number> --add-assignee @me`, the session's first write.
- Resolve: comment with the answer, close the ticket, then append a gist and link to the map's Decisions-so-far.
