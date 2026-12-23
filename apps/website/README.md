# Chef website

The landing page: a static page built with React and Vite. It imports nothing from the other workspaces.

```bash
bun run --cwd apps/website start
bun run --cwd apps/website build
```

The build goes to `apps/website/dist`. The page is rendered to HTML at build time, so it reads without JavaScript. Set `SITE_URL` to the public address when you build, for example `SITE_URL=https://suiramdev.github.io/chef/`: a path in it becomes the base of every link. Without it, the page has no canonical link and no preview image when it is shared.

## Publish

`.github/workflows/website.yml` publishes the site to GitHub Pages when a change to it reaches `main`, or when you run it from `main`:

```bash
gh workflow run website.yml --ref main
```

It needs two settings, once: in Settings > Pages, set the source to **GitHub Actions**. In Settings > Environments > `github-pages`, allow the `main` branch to deploy.

## Update for a release

- The download links always point to the latest release, so they need no change.
- Change the version in `src/components/Footer.tsx`, in `vite.config.ts`, and `public/og.png`, which shows it too.
- Replace `app-desktop.webp`, `app-desktop-small.webp` and `app-phone.webp` in `src/assets` when the app looks different.

## Pictures

- `wok.gif` is a video found [on Pinterest](https://i.pinimg.com/originals/39/f8/94/39f8940735cf7857b77a686e7710512c.gif), cropped and dithered like the New mission wallpaper. Its author is unknown. `wok-still.png` is one of its frames, for people who turn on reduced motion.
- `dusk.png` is the default New mission wallpaper.
- `agents/` holds the app's own avatars.
