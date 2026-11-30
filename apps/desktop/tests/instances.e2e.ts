import path from "node:path";

import { expect, test } from "@playwright/test";

import { withDesktop } from "./desktop-fixture";

const shots = process.env.CHEF_SCREENSHOTS;

test("joins an instance, signs in, edits the profile and signs out", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch({ CHEF_DAEMON_LOOPBACK_ONLY: "1" });
    const shot = async (name: string) => {
      if (shots) await desktop.screenshot(path.join(shots, `${name}.png`));
    };

    await desktop.resize(1280, 800);
    const switcher = window.getByRole("button", { name: /Switch instance/ });

    await switcher.click();

    await expect(window.getByRole("menuitemradio", { name: /.+/ })).toHaveCount(1);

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

    await window.getByLabel("Email").fill("ada@example.com");
    await window.getByLabel("Password").fill("correct horse");
    await shot("03-sign-in");
    await window.getByRole("button", { name: "Sign in" }).click();

    await expect(switcher).toContainText("Team server");

    await switcher.click();

    await expect(window.getByRole("menuitemradio")).toHaveCount(2);

    await shot("04-instance-switcher-joined");
    await window.keyboard.press("Escape");

    await window.getByRole("link", { name: "Settings", exact: true }).click();
    await window.getByRole("link", { name: "Profile", exact: true }).click();

    await expect(window.getByRole("heading", { name: "Profile", level: 1 })).toBeVisible();

    await window.getByLabel("Name").fill("Ada Lovelace");
    await window.getByRole("button", { name: "Save changes" }).click();

    await expect(window.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

    await shot("05-profile-settings");

    await window.getByRole("link", { name: "Instances", exact: true }).click();

    await expect(window.getByRole("heading", { name: "Instances", level: 1 })).toBeVisible();

    await shot("06-instances-settings");

    await window.getByRole("link", { name: "Profile", exact: true }).click();
    await window.getByRole("button", { name: "Sign out" }).click();

    await expect(window.getByRole("heading", { name: "Sign in to Team server" })).toBeVisible();

    await shot("07-signed-out-redirect");

    await window.getByRole("link", { name: "Back to this computer" }).click();

    await expect(switcher).not.toContainText("Team server");
  });
});
