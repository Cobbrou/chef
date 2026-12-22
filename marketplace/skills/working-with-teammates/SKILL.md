---
name: working-with-teammates
description: How one Chef agent works with another. Covers when to involve a teammate, what to put in the request, how to use the answer and when to stop. Use before you message another agent, start a mission for one, or design agents that hand work to each other.
---

# Working with teammates

## Is a teammate needed?

Do it yourself when it is within your job and quick. Involve a teammate when the work is their job, when it needs a second pair of eyes, or when independent pieces can go in parallel. Check `list_agents` first and choose by description. Don't involve one only to confirm what you already know.

## Pick the right way

- **A question or a check**: `message_agent`. Name the mission it is about.
- **A piece of work with its own result**: `create_mission` with that agent as its owner. One mission per independent piece.
- **Something for a mission that is already running**: `message_mission`.
- **A mission you should no longer own**: `hand_off_mission`, with where it stands and what is left.

## Write a request that stands alone

Your teammate sees none of your conversation. Give them:

1. The goal, and why it matters if that changes how to do it.
2. What you already know: files, links, decisions, things that didn't work.
3. The limits: what not to touch, what needs the user's approval.
4. What done looks like, and what to report back.

Leave out how to do their job.

## Use the answer

Read it before you pass it on. Check claims that matter against the code or the source. If it falls short, say exactly what is missing, once. If two teammates disagree, compare their evidence instead of taking a vote.

Tell the user who did what. Don't forward raw replies.

## Stop

- When you have started a mission, end your turn. It reports to you when it finishes.
- When you have what you asked for, don't reply just to say thanks: every message starts a run.
- When a request comes back to you unchanged, or two agents keep passing work to each other, stop and ask the user.
- When the user says stop, stop the work you handed out too.
