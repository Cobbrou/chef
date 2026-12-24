# Antigravity bridge

A [Pi](https://pi.dev) extension that lets [Chef](https://github.com/suiramdev/chef) run missions on a Google AI plan. It runs Gemini and the other models of your plan through the [Antigravity CLI](https://antigravity.google/docs/cli/acp) (`agy`) installed on your computer.

Google doesn't allow Antigravity sign-ins in other apps, so Chef's built-in **Antigravity** provider breaks its terms of service. This bridge exists to stay within them: Google [allows](https://antigravity.google/docs/faq) other apps to run the unmodified CLI, including over the [Agent Client Protocol](https://agentclientprotocol.com) (ACP).

## Install

1. Install the [Antigravity CLI](https://antigravity.google/download), version 1.6.2 or later.
2. In Chef, open **Marketplace › Plug-ins** and install `chef-antigravity-bridge`. You need `npm` on your `PATH`.
3. In **Settings › Models**, add an account, choose **Antigravity CLI** and sign in with the Google account that has your plan. If `agy` is already signed in, Chef uses that account.
4. Choose an **Antigravity CLI** model in the model picker.

If `agy` isn't on your `PATH`, set `pathToExecutable` in `<data>/pi/agent/antigravity-bridge.json`.

## What to expect

- Antigravity does the work with its own agent and tools. Before each tool runs, Chef applies the chat's approval mode, as it does for other models.
- Chef's own tools aren't available on these models: missions, agent messages, sub-agents, interfaces, and the MCP servers and skills set up in Chef. Antigravity uses the ones set up in `agy`.
- When Antigravity asks you a question, Chef shows it. A question with more than four options is asked in the reply instead.
- After you rewind or fork a mission, Antigravity continues from the message you kept.
- These models only run conversations. Background tasks, such as titles and read-only runs, need another model.
- Commands left running in the background stop when the turn ends.
- Usage counts against your Google plan. Run `agy usage` to see what is left.
- Removing the account in Chef doesn't sign `agy` out. Run `agy logout` for that.

## How it works

Each turn starts `agy acp` in the mission's folder and continues the same Antigravity conversation. A [hook](https://antigravity.google/docs/hooks) passes each tool call to Chef for approval, because ACP's own permission requests skip the tools your Antigravity settings already allow. Your `deny` rules still block a tool Chef approved.

Chef never reads Antigravity's tokens: `agy` keeps its own sign-in, and Chef only stores that you signed in.

Google doesn't allow using the CLI as a plain model behind another agent, so this extension leaves the work to Antigravity.

## Work on it

In a development copy of Chef, use **Add plug-in** with the full path to this folder. Its tests are in `apps/daemon/tests/pi-antigravity-bridge.test.ts`.

## Publish

Raise `version` in `package.json`, then run this from this folder, signed in to npm:

```bash
npm publish
```

## License

[MIT](LICENSE)
