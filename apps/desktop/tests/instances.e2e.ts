import path from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "playwright";

import { withDesktop, type DesktopFixture } from "./desktop-fixture";

const shots = process.env.CHEF_SCREENSHOTS;

async function joinTeamServer(window: Page, shot: (name: string) => Promise<void>) {
  const switcher = window.getByRole("button", { name: /Switch instance/ });

  await switcher.click();

  await expect(window.getByRole("menuitemradio")).toHaveCount(1);

  await shot("01-instance-switcher-local");
  await window.getByRole("menuitem", { name: "Connect to an instance" }).click();

  await expect(window.getByRole("heading", { name: "Connect to an instance" })).toBeVisible();

  await window.getByRole("button", { name: "Continue" }).click();

  await expect(window.getByText(/Enter the address of a Chef instance/)).toBeVisible();

  await window.getByLabel("Instance address").fill("chef.example.com");
  await window.getByLabel("Name (optional)").fill("Team server");
  await shot("02-connect-to-instance");
  await window.getByRole("button", { name: "Continue" }).click();

  await expect(window.getByRole("heading", { name: "Sign in to Team server" })).toBeVisible();

  return switcher;
}

const shooter = (desktop: DesktopFixture) => async (name: string) => {
  if (shots) await desktop.screenshot(path.join(shots, `${name}.png`));
};

test("joins an instance, signs up, edits the profile, signs out and back in", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch({ CHEF_DAEMON_LOOPBACK_ONLY: "1" });
    const shot = shooter(desktop);

    await desktop.resize(1280, 800);
    const switcher = await joinTeamServer(window, shot);

    await shot("03-sign-in");
    await window.getByRole("link", { name: "Create an account" }).click();

    await expect(
      window.getByRole("heading", { name: "Create your account on Team server" }),
    ).toBeVisible();

    await window.getByLabel("Password").fill("short");
    await window.getByRole("button", { name: "Create account" }).click();

    await expect(window.getByText("Enter your name.")).toBeVisible();
    await expect(window.getByText("Use at least 8 characters.")).toBeVisible();

    await window.getByLabel("Name").fill("Ada Lovelace");
    await window.getByLabel("Email").fill("ada@example.com");
    await window.getByLabel("Password").fill("correct horse");
    await shot("04-sign-up");
    await window.getByRole("button", { name: "Create account" }).click();

    await expect(switcher).toContainText("Team server");

    await switcher.click();

    await expect(window.getByRole("menuitemradio")).toHaveCount(2);

    await shot("05-instance-switcher-joined");
    await window.keyboard.press("Escape");

    await window.getByRole("link", { name: "Settings", exact: true }).click();
    await window.getByRole("link", { name: "Profile", exact: true }).click();

    await expect(window.getByRole("heading", { name: "Profile", level: 1 })).toBeVisible();
    await expect(window.getByLabel("Name")).toHaveValue("Ada Lovelace");

    await window.getByLabel("Name").fill("Ada King");
    await window.getByRole("button", { name: "Save changes" }).click();

    await expect(window.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

    await shot("06-profile-settings");

    await window.getByRole("link", { name: "Instances", exact: true }).click();

    await expect(window.getByRole("heading", { name: "Instances", level: 1 })).toBeVisible();

    await shot("07-instances-settings");

    await window.getByRole("link", { name: "Profile", exact: true }).click();
    await window.getByRole("button", { name: "Sign out" }).click();

    await expect(window.getByRole("heading", { name: "Sign in to Team server" })).toBeVisible();

    await shot("08-signed-out-redirect");
    await window.getByLabel("Email").fill("ada@example.com");
    await window.getByLabel("Password").fill("correct horse");
    await window.getByRole("button", { name: "Sign in" }).click();

    await expect(switcher).toContainText("ada@example.com");
  });
});

test("hides sign-up when the instance turns it off", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch({
      CHEF_DAEMON_LOOPBACK_ONLY: "1",
      CHEF_SIGN_UP_DISABLED: "1",
    });

    const shot = shooter(desktop);

    await desktop.resize(1280, 800);
    await joinTeamServer(window, async () => {});

    await expect(window.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(window.getByRole("link", { name: "Create an account" })).toHaveCount(0);

    await shot("09-sign-in-sign-up-off");
    await window.evaluate(() => {
      globalThis.location.hash = globalThis.location.hash.replace(/sign-in$/, "sign-up");
    });

    await expect(window.getByRole("heading", { name: "Sign-up is turned off" })).toBeVisible();
    await expect(window.getByRole("button", { name: "Create account" })).toHaveCount(0);

    await shot("10-sign-up-off");
    await window.getByRole("link", { name: "Go to sign-in" }).click();

    await expect(window.getByRole("heading", { name: "Sign in to Team server" })).toBeVisible();
  });
});
