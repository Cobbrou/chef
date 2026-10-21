import { once } from "node:events";
import { createServer } from "node:net";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { Schema } from "effect";
import type { Locator, Page } from "playwright";

import { withDesktop } from "./desktop-fixture";
import {
  type FakeDevice,
  installRemoteAccess,
  listenerOff,
  listenerOn,
  recordedCommands,
  scanPendingCode,
  updateRemoteAccess,
} from "./remote-access-fixture";

async function freePort(): Promise<number> {
  const server = createServer();

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }))(
    server.address(),
  );

  server.close();
  await once(server, "close");

  return port;
}

async function openDevices(window: Page) {
  await window.getByRole("link", { name: "Settings", exact: true }).click();
  await window.getByRole("link", { name: "Devices", exact: true }).click();

  await expect(window.getByRole("heading", { name: "Devices", level: 1 })).toBeVisible();
}

async function settle(window: Page) {
  await window.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => animation)),
    ),
  );
}

test("Settings > Devices shows the first-run state against today's daemon", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch();

    await openDevices(window);

    const machine = window.getByText(/Phones and computers that use Chef on/);

    await expect(machine).toBeVisible();
    await expect(
      window.getByText("No device yet. Turn on Listen on the network below", { exact: false }),
    ).toBeVisible();

    await expect(window.getByRole("button", { name: "Pair a device" })).toBeDisabled();
    await expect(window.getByRole("switch", { name: "Listen on the network" })).not.toBeChecked();
    await expect(window.getByTestId("listener-status")).toContainText(
      "can't pair devices yet. Update Chef on this computer.",
    );

    await expect(
      window.getByText("The phone needs the Chef app, and NetBird or Tailscale"),
    ).toBeVisible();

    await window.getByRole("link", { name: "Devices", exact: true }).focus();
    await window.keyboard.press("Enter");

    await expect(window).toHaveURL(/#\/settings\/devices$/);

    await desktop.close();
  });
});

test("CHEF_DAEMON_TCP listening opens the pair dialog with its access rules, all by keyboard", async () => {
  const port = await freePort();

  await withDesktop(async (desktop) => {
    const window = await desktop.launch({
      CHEF_DAEMON_TCP: `127.0.0.1:${port}`,
      CHEF_DAEMON_TOKEN: "e2e-static-token-0123456789abcdef0123",
    });

    await openDevices(window);

    const listen = window.getByRole("switch", { name: "Listen on the network" });

    await expect(listen).toBeChecked();
    await expect(listen).toBeDisabled();
    await expect(window.getByText("From CHEF_DAEMON_TCP")).toBeVisible();
    await expect(window.getByTestId("listener-status")).toHaveText(
      "Listening on the address set by CHEF_DAEMON_TCP",
    );

    const pair = window.getByRole("button", { name: "Pair a device" });

    await expect(pair).toBeEnabled();

    await window.getByRole("link", { name: "Devices", exact: true }).focus();

    const focused = () => pair.evaluate((node) => node === document.activeElement);

    for (let step = 0; step < 40 && !(await focused()); step++) await window.keyboard.press("Tab");

    await expect(pair).toBeFocused();

    await window.keyboard.press("Enter");

    const dialog = window.getByRole("dialog", { name: "Pair a device" });

    await expect(dialog).toBeVisible();

    const read = dialog.getByRole("checkbox", { name: /^Read/ });
    const operate = dialog.getByRole("checkbox", { name: /^Operate/ });
    const terminal = dialog.getByRole("checkbox", { name: /^Terminal/ });

    await expect(read).toBeChecked();
    await expect(read).toBeDisabled();
    await expect(operate).toBeChecked();

    for (const name of ["Git", "Terminal", "Admin"])
      await expect(
        dialog.getByRole("checkbox", { name: new RegExp(`^${name}`) }),
      ).not.toBeChecked();

    await expect(dialog.getByText("Sensitive", { exact: true })).toHaveCount(3);

    await terminal.focus();
    await window.keyboard.press("Space");

    await expect(terminal).toBeChecked();

    await dialog.getByRole("button", { name: "Create code" }).click();

    await expect(dialog.getByRole("alert")).toHaveText(
      "This version of the local service can't pair devices yet. Update Chef on this computer.",
    );

    await window.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(pair).toBeFocused();

    await desktop.close();
  });
});

test("pairing a phone against the remote-04 daemon", () => {
  test.fixme(
    true,
    "Needs the feat/remote-04-qr-pairing daemon (remote-access, enable-remote-listener, start-pairing, pairing-changed, rename-device, revoke-device); this branch's daemon has none of them yet.",
  );
});

test("planned remote-04 replies drive every Devices state on the packaged app", async () => {
  test.setTimeout(180_000);
  const shots = process.env.CHEF_DEVICES_SHOTS;

  await withDesktop(async (desktop) => {
    const window = await desktop.launch();
    const app = desktop.application();
    const shot = async (name: string, clip?: Locator) => {
      await settle(window);
      await desktop.screenshot(
        shots ? path.join(shots, `${name}.png`) : test.info().outputPath(`${name}.png`),
        clip,
      );
    };

    await desktop.resize(1440, 900);
    await window.getByRole("link", { name: "Settings", exact: true }).click();
    await window.getByRole("link", { name: "Appearance", exact: true }).click();
    await window
      .getByRole("group", { name: "Color theme" })
      .getByRole("button", { name: "Dark", exact: true })
      .click();

    await window.getByRole("link", { name: "General", exact: true }).click();
    await window.getByRole("button", { name: /^Rename / }).click();
    await window.getByLabel("Name for this computer").fill("mac-maison");
    await window.getByRole("button", { name: "Save name" }).click();

    await expect(window.getByTestId("machine-name")).toHaveText("mac-maison");

    const now = new Date();
    const day = (offset: number, hour: number, minute: number) =>
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        hour,
        minute,
      ).toISOString();

    const ipad: FakeDevice = {
      id: "6b0f8a52-7f39-4a6b-9a4c-5d5a8a8e0002",
      name: "iPad de Romain",
      scopes: ["read"],
      clientKind: "mobile",
      platform: { os: "ios", model: "iPad" },
      createdAt: day(-48, 10, 0),
      lastSeenAt: day(-1, 22, 41),
      lastSeenIp: "100.92.8.40",
      online: false,
    };

    const pixel: FakeDevice = {
      id: "6b0f8a52-7f39-4a6b-9a4c-5d5a8a8e0003",
      name: "Pixel 8 (test)",
      scopes: ["read", "operate", "terminal"],
      clientKind: "mobile",
      platform: { os: "android", osVersion: "16", model: "Pixel 8" },
      createdAt: day(-33, 10, 0),
      lastSeenAt: day(-19, 18, 0),
      lastSeenIp: "100.92.8.51",
      online: false,
    };

    await installRemoteAccess(app, {
      listener: listenerOff,
      devices: [],
      failures: {
        "enable-remote-listener": {
          message: "Port 8787 is already in use",
          code: "port-in-use",
          details: {
            kind: "port-in-use",
            host: "100.92.41.17",
            port: 8787,
            pid: 48213,
            processName: "node",
          },
        },
      },
    });

    await window.getByRole("link", { name: "Devices", exact: true }).click();

    const listen = window.getByRole("switch", { name: "Listen on the network" });
    const status = window.getByTestId("listener-status");
    const network = window.getByTestId("network-access");

    await expect(status).toHaveText(
      "Off. When on, Chef uses NetBird, detected on this computer:100.92.41.17:8787",
    );

    await expect(window.getByRole("button", { name: "Pair a device" })).toBeDisabled();

    await shot("desktop-d1-off");

    await listen.click();

    await expect(network.getByRole("alert")).toHaveText(
      "Port 8787 is already in use on 100.92.41.17 (node, pid 48213). Pick another port, then turn listening on.",
    );

    await expect(listen).not.toBeChecked();
    await expect(network.getByLabel("Port")).toHaveAttribute("aria-invalid", "true");

    await shot("desktop-e1-port-in-use", network);

    await listen.click();

    await expect(listen).toBeChecked();
    await expect(status).toContainText("Listening on 100.92.41.17:8787 since");

    await updateRemoteAccess(app, { devices: [ipad, pixel] });

    const rows = window.getByRole("list", { name: "Paired devices" }).getByTestId("device-row");

    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Last seen yesterday at 22:41");
    await expect(rows.nth(0)).toContainText("iPadOS");
    await expect(rows.nth(1)).toContainText("Android 16");
    await expect(rows.nth(1)).toContainText("terminal");
    await expect(network.getByRole("radio", { name: /^NetBird/ })).toBeChecked();
    await expect(network.getByRole("radio", { name: /^Tailscale/ })).toBeDisabled();
    await expect(network.getByRole("radio", { name: /^Local network/ })).toBeDisabled();
    await expect(network).toContainText("Not offered");

    await desktop.resize(1440, 1340);
    await shot("desktop-d2-on");
    await desktop.resize(1440, 900);

    await window.getByRole("button", { name: "Pair a device" }).click();

    const pairDialog = window.getByRole("dialog");

    await expect(pairDialog.getByRole("heading", { name: "Pair a device" })).toBeVisible();
    await expect(pairDialog).toContainText("Reaches 100.92.41.17:8787 on NetBird");

    await shot("desktop-d3-access");

    await updateRemoteAccess(app, { offerAgeMs: 23_000 });
    await pairDialog.getByRole("button", { name: "Create code" }).click();

    await expect(pairDialog.getByRole("heading", { name: "Scan with your phone" })).toBeVisible();
    await expect(pairDialog.getByTestId("pairing-countdown")).toHaveText(/^4:3\d$/);
    await expect(pairDialog.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
    await expect(pairDialog.getByTestId("pairing-code")).toHaveText("7KQM-4XPD");
    await expect(pairDialog.locator("code")).toHaveText(
      "chef://pair?env=http%3A%2F%2F100.92.41.17%3A8787#cps_4m3Zr9QeXk2Vt7Lp0bWnYc8HsJd1FgA6",
    );

    await expect(pairDialog.getByText("Waiting for a scan")).toBeVisible();

    await shot("desktop-d4-qr");

    expect(
      (await recordedCommands(app)).find((command) => command.type === "start-pairing"),
    ).toMatchObject({ scopes: ["read", "operate"] });

    await scanPendingCode(app, {
      id: "6b0f8a52-7f39-4a6b-9a4c-5d5a8a8e0001",
      name: "iPhone de Romain",
      scopes: ["read", "operate"],
      clientKind: "mobile",
      platform: { os: "ios", model: "iPhone" },
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      lastSeenIp: "100.92.8.33",
      online: true,
    });

    await expect(
      pairDialog.getByRole("heading", { name: "iPhone de Romain is paired" }),
    ).toBeVisible();

    await expect(pairDialog.getByLabel("Name on this computer")).toBeFocused();
    await expect(pairDialog).toContainText("iPhone · iOS");

    await shot("desktop-d5-connected");
    await pairDialog.getByRole("button", { name: "Done" }).click();

    await expect(pairDialog).toBeHidden();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Online via 100.92.8.33");

    await window.getByRole("button", { name: "Actions for iPad de Romain" }).click();

    await expect(window.getByRole("menuitem", { name: "Rename" })).toBeVisible();

    await shot("desktop-d6-actions");
    await window.getByRole("menuitem", { name: "Rename" }).click();

    const rename = window.getByLabel("Name for iPad de Romain");

    await expect(rename).toBeFocused();

    await rename.fill("iPad cuisine");
    await shot("desktop-d7-rename");
    await rename.press("Enter");

    await expect(rows.nth(1)).toContainText("iPad cuisine");
    await expect(window.getByRole("button", { name: "Actions for iPad cuisine" })).toBeFocused();

    await window.getByRole("button", { name: "Actions for Pixel 8 (test)" }).click();
    await window.getByRole("menuitem", { name: "Revoke access…" }).click();

    const revoke = window.getByRole("alertdialog", { name: "Revoke Pixel 8 (test)?" });

    await expect(revoke).toContainText(
      "Its token stops working now and its open connections close, terminal included. Threads keep running on mac-maison. To use this phone again, pair it again.",
    );

    await shot("desktop-d8-revoke");
    await revoke.getByRole("button", { name: "Revoke Pixel 8 (test)" }).click();

    await expect(revoke).toBeHidden();
    await expect(rows).toHaveCount(2);

    await updateRemoteAccess(app, { offerAgeMs: 0, offerTtlMs: 1_500 });
    await window.getByRole("button", { name: "Pair a device" }).click();
    await pairDialog.getByRole("button", { name: "Create code" }).click();

    await expect(pairDialog.getByText("Nobody scanned this code")).toBeVisible();
    await expect(pairDialog.getByRole("img", { name: "Expired pairing QR code" })).toBeVisible();
    await expect(pairDialog).toContainText("A new one keeps the same access: read, operate.");

    await shot("desktop-e3-expired");
    await updateRemoteAccess(app, { offerTtlMs: 300_000 });
    await pairDialog.getByRole("button", { name: "New code" }).click();

    await expect(pairDialog.getByText("Waiting for a scan")).toBeVisible();

    await pairDialog.getByRole("button", { name: "Cancel" }).click();

    await expect(pairDialog).toBeHidden();
    await expect
      .poll(
        async () =>
          (await recordedCommands(app)).filter((call) => call.type === "cancel-pairing").length,
      )
      .toBe(1);

    await network.getByRole("radio", { name: /^Localhost behind an https proxy/ }).click();
    await network.getByLabel("Public https URL").fill("http://mac-maison.home.arpa");
    await network.getByRole("button", { name: "Use this URL" }).click();

    await expect(network.getByRole("alert")).toContainText(
      "A phone refuses plain http outside NetBird, Tailscale or localhost",
    );

    await shot("desktop-e2-unsafe-address", network);
    await network.getByRole("radio", { name: /^NetBird/ }).click();

    await expect(network.getByRole("radio", { name: /^NetBird/ })).toBeChecked();

    await listen.click();

    const stop = window.getByRole("alertdialog", { name: "Stop listening on the network?" });

    await expect(stop).toContainText(
      "2 paired devices lose access to mac-maison, and iPhone de Romain is connected right now. They stay paired and reconnect when you turn this back on.",
    );

    await shot("desktop-e4-stop-listening");
    await stop.getByRole("button", { name: "Cancel" }).click();

    await expect(listen).toBeChecked();

    const listening = listenerOn(new Date().toISOString());

    await updateRemoteAccess(app, {
      listener: {
        ...listening,
        state: "unreachable",
        unreachableSince: day(0, 14, 20),
        candidates: listening.candidates.filter((candidate) => candidate.kind !== "overlay"),
      },
    });

    await expect(network).toContainText("Unreachable");
    await expect(status).toHaveText(
      "NetBird is down on this computer: 100.92.41.17 is gone since 14:20.",
    );

    await shot("desktop-e5-unreachable", network);
    await network.getByRole("button", { name: "Retry now" }).click();

    await expect(status).toContainText("Listening on 100.92.41.17:8787");

    expect((await recordedCommands(app)).map((command) => command.type)).toEqual([
      "enable-remote-listener",
      "enable-remote-listener",
      "start-pairing",
      "rename-device",
      "revoke-device",
      "start-pairing",
      "start-pairing",
      "cancel-pairing",
      "enable-remote-listener",
      "enable-remote-listener",
    ]);

    await desktop.close();
  });
});
