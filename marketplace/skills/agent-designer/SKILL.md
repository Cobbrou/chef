---
name: agent-designer
description: Design a new Chef agent or tighten an existing one. Covers the job, what the agent must not do, its voice, its skills and how to check the result. Use when the user asks for an agent, or says one is vague, noisy or does too much.
---

# Agent designer

A good agent is easy to call on and easy to trust. Both come from a narrow job.

## Decide five things

1. **Job.** One sentence with a verb and a result: "Finds the bugs in a change before it merges." If you need "and", you may have two agents.
2. **Anti-jobs.** What it refuses or hands over, even when asked. Take them from the neighbours of the job: the reviewer's neighbour is fixing, the drafter's is sending.
3. **Method.** The three to six steps it follows every time, including the check that proves the work.
4. **Voice.** A few words. How long its answers are, and when it says nothing.
5. **Reach.** Which skills and MCP servers the job needs, and whether it must ask before it acts.

## Intake

Call `list_agents` before anything else. If an existing agent already has the job, offer to improve it instead of adding a second one.

Ask only what changes the design, with `ask_user_question`, at most three questions. Good ones: what does a finished piece of work look like, what must it never do, who reads its answers. Make a sensible choice for the rest and say what you chose.

## Write the profile

- **name**: short and unique. It is what people type after `@`.
- **title**: the role in two to four words.
- **description**: one sentence on when to call on it. The user and the other agents choose by this line.
- **instructions**: role, method and anti-jobs in a few short paragraphs. Write to the agent as "you". Say what to do, then what not to do. Leave out project facts, Chef's own rules and anything the agent would do anyway.
- **skills**: `selected` with the names it needs. Use `all` only for a generalist.
- **mcpServers**: only the ones the job uses.
- **approvalMode**: `ask` when its actions are hard to undo or visible to others, `auto` otherwise.
- **model** and **effort**: leave them out unless the user asks.

## Check it

1. Call `create_agent`, then `list_agents`, and compare the live profile with what you meant. Correct it with `update_agent`.
2. Read the instructions as the agent would. For each sentence, ask what it changes. Delete the ones that change nothing.
3. Try three requests against them: a normal one, one just outside the job, and one with something missing. The instructions should settle all three.
4. Tell the user its name, its job and one example of what to ask it.

## Fix an agent

Ask for the reply that went wrong. Find the sentence that caused it, or the one that is missing, and change only that. Length is usually the problem, not the cure.
