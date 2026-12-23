# Antigravity

A [Pi](https://pi.dev) extension that lets [Chef](https://github.com/suiramdev/chef) run missions on a Google AI plan. It runs Gemini and the other models of your plan through the [Antigravity CLI](https://antigravity.google/docs/cli/headless) (`agy`) installed on your computer.

## Install

1. Install the [Antigravity CLI](https://antigravity.google/download), version 1.5.22 or later.
2. In Chef, open **Marketplace › Plug-ins** and install `chef-antigravity`. You need `npm` on your `PATH`.
3. In **Settings › Models**, add an account, choose **Antigravity** and sign in with the Google account that has your plan. If `agy` is already signed in, Chef uses that account.
4. Choose an **Antigravity** model in the model picker.

If `agy` isn't on your `PATH`, set `pathToExecutable` in `<data>/pi/agent/antigravity.json`.

## What to expect

- Antigravity does the work with its own agent and tools. Before each tool runs, Chef applies the chat's approval mode, as it does for other models.
- Chef's own tools aren't available on these models: missions, agent messages, sub-agents, interfaces, questions, and the MCP servers and skills set up in Chef. Antigravity uses the ones set up in `agy`.
- Images aren't sent. Headless mode only takes text.
- These models only run conversations. Background tasks, such as titles and read-only runs, need another model.
- Commands left running in the background stop when the turn ends.
- Usage counts against your Google plan. Run `agy usage` to see what is left.
- Removing the account in Chef doesn't sign `agy` out. Run `agy logout` for that.

## How it works

Each turn starts `agy` in headless mode in the mission's folder and continues the same Antigravity conversation. A [hook](https://antigravity.google/docs/hooks) passes each tool call to Chef for approval. Chef never reads Antigravity's tokens: `agy` keeps its own sign-in, and Chef only stores that you signed in.

Google [allows](https://antigravity.google/docs/faq) running the unmodified CLI in headless mode from another app. It doesn't allow using it as a plain model behind another agent, so this extension leaves the work to Antigravity.

## Work on it

In a development copy of Chef, use **Add plug-in** with the full path to this folder. Its tests are in `apps/daemon/tests/pi-antigravity.test.ts`.

## Publish

Raise `version` in `package.json`, then run this from this folder, signed in to npm:

```bash
npm publish
```

## License

[MIT](LICENSE)
