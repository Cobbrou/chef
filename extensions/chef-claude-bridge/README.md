# Claude bridge

A [Pi](https://pi.dev) extension that lets [Chef](https://github.com/suiramdev/chef) use Claude Code as a model provider. It runs Claude models through the `claude` command installed on your computer, with the account it is signed in to.

## Install

1. Install [Claude Code](https://code.claude.com/docs) and run `claude` once in a terminal to sign in.
2. In Chef, open **Marketplace › Plug-ins** and install `chef-claude-bridge`. You need `npm` on your `PATH`.
3. Choose a **Claude Code** model in the model picker.

Installing also downloads Anthropic's [Claude Agent SDK](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) from npm. The SDK is not part of this package and is under [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance).

If `claude` isn't on your `PATH`, set `provider.pathToClaudeCodeExecutable` in `<data>/pi/agent/claude-bridge.json`.

## Work on it

In a development copy of Chef, use **Add plug-in** with the full path to this folder. Its tests are in `apps/daemon/tests/pi-claude-bridge.test.ts`.

## Publish

Raise `version` in `package.json`, then run this from this folder, signed in to npm:

```bash
npm publish
```

Chef offers the new version to people who installed the plug-in.

## License

[MIT](LICENSE)
