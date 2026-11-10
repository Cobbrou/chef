import { readFileSync } from "node:fs";
import path from "node:path";

import { Option, Schema } from "effect";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import electronUpdater from "electron-updater";

import { diskImageUrl } from "./update-feed";

type Progress = { error: string | null } & (
  | { status: "disabled" | "idle" | "checking" }
  | { status: "available"; version: string; manual: boolean }
  | { status: "downloading"; version: string; percent: number }
  | { status: "ready"; version: string }
);

export type AppUpdate = Progress & { currentVersion: string };

const checkInterval = 4 * 60 * 60 * 1000;

// SAFETY: macOS only lets a signed app replace itself and Chef ships unsigned, so there an update opens the new disk image instead of installing it.
const manual = process.platform === "darwin";

const decodeManifest = Schema.decodeUnknownOption(Schema.Struct({ updateUrl: Schema.String }));

function feedUrl(): string | null {
  if (!app.isPackaged) return null;
  if (process.env.CHEF_UPDATE_URL) return process.env.CHEF_UPDATE_URL;

  const manifest = decodeManifest(
    JSON.parse(readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")),
  );

  return Option.isSome(manifest) ? manifest.value.updateUrl : null;
}

export function startUpdates(): void {
  const { autoUpdater } = electronUpdater;
  const feed = feedUrl();
  let update: AppUpdate = { currentVersion: app.getVersion(), status: "disabled", error: null };
  let diskImage: string | null = null;

  const publish = (progress: Progress) => {
    update = { currentVersion: app.getVersion(), ...progress };

    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.webContents.isDestroyed())
        window.webContents.send("chef:app-update-changed", update);
    }
  };

  const check = () => {
    if (update.status === "idle" || update.status === "available")
      void autoUpdater.checkForUpdates().catch(() => undefined);
  };

  ipcMain.handle("chef:app-update", () => update);
  ipcMain.on("chef:check-for-app-update", check);
  ipcMain.on("chef:apply-app-update", () => {
    if (update.status === "ready") autoUpdater.quitAndInstall(true, true);
    else if (update.status === "available" && diskImage) void shell.openExternal(diskImage);
    else if (update.status === "available") {
      publish({ status: "downloading", version: update.version, percent: 0, error: null });
      void autoUpdater.downloadUpdate().catch(() => undefined);
    }
  });

  // SAFETY: only an installed Chef with a feed can update: a development run, an unpacked Linux folder or a build without a feed address has nothing to replace itself with.
  if (!feed || !autoUpdater.isUpdaterActive()) return;

  autoUpdater.setFeedURL({ provider: "generic", url: feed });
  autoUpdater.autoDownload = false;
  // SAFETY: Chef updates when the user asks to. Installing on quit would also start the new AppImage, so quitting Chef would reopen it.
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on("checking-for-update", () => {
    if (update.status === "idle") publish({ status: "checking", error: null });
  });

  autoUpdater.on("update-not-available", () => publish({ status: "idle", error: null }));

  autoUpdater.on("update-available", ({ version, files }) => {
    diskImage = manual
      ? diskImageUrl(
          feed,
          files.map((file) => file.url),
          process.arch,
        )
      : null;

    if (manual && !diskImage) {
      console.warn(`Chef ${version} has no disk image for ${process.arch}.`);
      publish({ status: "idle", error: null });
    } else publish({ status: "available", version, manual, error: null });
  });

  autoUpdater.on("download-progress", ({ percent }) => {
    if (update.status === "downloading") publish({ ...update, percent: Math.floor(percent) });
  });

  autoUpdater.on("update-downloaded", ({ version }) =>
    publish({ status: "ready", version, error: null }),
  );

  autoUpdater.on("error", (error) => {
    console.warn("Chef update failed:", error.message);

    if (update.status === "downloading")
      publish({
        status: "available",
        version: update.version,
        manual,
        error: "The update couldn't be downloaded. Try again.",
      });
    else if (update.status === "ready")
      publish({ ...update, error: "The update couldn't be installed. Try again." });
    else if (update.status === "checking")
      publish({ status: "idle", error: "Chef couldn't check for updates. Try again later." });
  });

  publish({ status: "idle", error: null });
  check();
  setInterval(check, checkInterval);
}
