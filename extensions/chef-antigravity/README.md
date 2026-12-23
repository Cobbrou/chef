# Antigravity

A [Pi](https://pi.dev) extension that lets [Chef](https://github.com/suiramdev/chef) use the models of a Google AI plan. It signs in to Google Antigravity with your Google account and sends requests straight to Antigravity's service.

> [!WARNING]
> Google [doesn't allow](https://antigravity.google/docs/faq) Antigravity sign-ins in other apps. It may suspend your access to Antigravity.

## Install

1. In Chef, open **Marketplace › Plug-ins** and install `chef-antigravity`. You need `npm` on your `PATH`.
2. In **Settings › Models**, add an account, choose **Antigravity** and sign in with the Google account that has your plan. If the last page doesn't load, for example because Chef runs on another computer, copy its address and paste it in Chef.
3. Choose an **Antigravity** model in the model picker.

## How it works

- The sign-in uses the Antigravity CLI's OAuth client, and requests carry the CLI's `User-Agent`. Google can change or block either at any time. Both are in [`src/client.ts`](src/client.ts).
- The sign-in asks for access to your Google Cloud account, because that is what the Antigravity client requests. Chef only calls the Antigravity service with it.
- Chef keeps the sign-in sealed in its own database.
- Pi runs the agent, so Chef's tools, approvals, skills and MCP servers work as they do on other models.
- The model list is in [`src/models.ts`](src/models.ts). Update it when Google adds or retires models.

The approach comes from [cortexkit/antigravity-auth](https://github.com/cortexkit/antigravity-auth) (MIT).

## Work on it

In a development copy of Chef, use **Add plug-in** with the full path to this folder. Its tests are in `apps/daemon/tests/pi-antigravity.test.ts`.

## Publish

Raise `version` in `package.json`, then run this from this folder, signed in to npm:

```bash
npm publish
```

## License

[MIT](LICENSE)
