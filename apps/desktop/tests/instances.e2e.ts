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
  if (!shots) return;
  // SAFETY: screenshots only; let dialog and menu transitions finish so the capture isn't mid-animation.
  await new Promise((resolve) => setTimeout(resolve, 400));
  await desktop.screenshot(path.join(shots, `${name}.png`));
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

async function signUp(window: Page, name: string, email: string) {
  await window.getByRole("link", { name: "Create an account" }).click();
  await window.getByLabel("Name").fill(name);
  await window.getByLabel("Email").fill(email);
  await window.getByLabel("Password").fill("correct horse");
  await window.getByRole("button", { name: "Create account" }).click();
}

async function openSettings(window: Page, page: string) {
  const exit = window.getByRole("link", { name: "Exit settings", exact: true });

  if ((await exit.count()) === 0)
    await window.getByRole("link", { name: "Settings", exact: true }).click();

  await window.getByRole("link", { name: page, exact: true }).click();

  await expect(window.getByRole("heading", { name: page, level: 1 })).toBeVisible();
}

async function signOut(window: Page) {
  await openSettings(window, "Profile");
  await window.getByRole("button", { name: "Sign out" }).click();

  await expect(window.getByRole("heading", { name: "Sign in to Team server" })).toBeVisible();
}

async function signIn(window: Page, email: string) {
  await window.getByLabel("Email").fill(email);
  await window.getByLabel("Password").fill("correct horse");
  await window.getByRole("button", { name: "Sign in" }).click();
}

test("hides open sign-up when the instance turns it off, but still admits invited users", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch({
      CHEF_DAEMON_LOOPBACK_ONLY: "1",
      CHEF_SIGN_UP_DISABLED: "1",
    });

    const shot = shooter(desktop);

    await desktop.resize(1280, 800);
    await joinTeamServer(window, async () => {});

    await expect(window.getByText("Invited?")).toBeVisible();
    await expect(window.getByText(/New to Team server/)).toHaveCount(0);

    await shot("09-sign-in-sign-up-off");
    await window.getByRole("link", { name: "Create an account" }).click();

    await expect(window.getByRole("heading", { name: "Sign-up is invite-only" })).toBeVisible();

    await shot("10-sign-up-off");
    await window.getByRole("link", { name: "Sign in", exact: true }).click();
    await signUp(window, "Ada Lovelace", "ada@example.com");
    await openSettings(window, "Users");
    await window.getByRole("button", { name: "Invite user" }).click();
    await window.getByLabel("Email").fill("bob@example.com");
    await window.getByRole("button", { name: "Send invite" }).click();
    await signOut(window);
    await signUp(window, "Carol", "carol@example.com");

    await expect(window.getByText("This email has no invite.", { exact: false })).toBeVisible();

    await window.getByLabel("Name").fill("Bob");
    await window.getByLabel("Email").fill("bob@example.com");
    await window.getByRole("button", { name: "Create account" }).click();
    await openSettings(window, "Users");

    await expect(window.getByRole("list", { name: "Users" }).getByRole("listitem")).toHaveCount(2);
    await expect(window.getByRole("list", { name: "Pending invites" })).toHaveCount(0);
  });
});

test("admins invite, change roles and remove users; members only see the list", async () => {
  await withDesktop(async (desktop) => {
    const window = await desktop.launch({ CHEF_DAEMON_LOOPBACK_ONLY: "1" });
    const shot = shooter(desktop);

    await desktop.resize(1280, 800);
    await joinTeamServer(window, async () => {});
    await signUp(window, "Ada Lovelace", "ada@example.com");
    await openSettings(window, "Users");
    const users = window.getByRole("list", { name: "Users" });

    await expect(users.getByRole("listitem")).toHaveCount(1);
    await expect(users).toContainText("You");

    await window.getByRole("combobox", { name: "Role of Ada Lovelace" }).click();
    await window.getByRole("option", { name: "Member" }).click();

    await expect(window.getByText(/is the only admin/)).toBeVisible();

    await window.getByRole("button", { name: "Invite user" }).click();
    await window.getByLabel("Email").fill("ada@example.com");
    await window.getByRole("button", { name: "Send invite" }).click();

    await expect(window.getByText("This person is already a user of this instance.")).toBeVisible();

    await window.getByLabel("Email").fill("grace@example.com");
    await window.getByRole("dialog").getByLabel("Role", { exact: true }).click();
    await window.getByRole("option", { name: "Admin" }).click();
    await shot("11-invite-user");
    await window.getByRole("button", { name: "Send invite" }).click();
    await window.getByRole("button", { name: "Invite user" }).click();
    await window.getByLabel("Email").fill("linus@example.com");
    await window.getByRole("button", { name: "Send invite" }).click();

    await expect(
      window.getByRole("list", { name: "Pending invites" }).getByRole("listitem"),
    ).toHaveCount(2);

    await signOut(window);
    await signUp(window, "Grace Hopper", "grace@example.com");
    await signOut(window);
    await signUp(window, "Bob Smith", "bob@example.com");
    await openSettings(window, "Users");

    await expect(users.getByRole("listitem")).toHaveCount(3);
    await expect(window.getByRole("button", { name: "Invite user" })).toHaveCount(0);
    await expect(window.getByRole("combobox")).toHaveCount(0);

    await shot("12-users-member-view");
    await signOut(window);
    await signIn(window, "nobody@example.com");

    await expect(window.getByText(/No account on this instance uses this email/)).toBeVisible();

    await signIn(window, "ada@example.com");
    await openSettings(window, "Users");

    await expect(users.getByRole("listitem").filter({ hasText: "Grace Hopper" })).toContainText(
      "Admin",
    );

    await window.getByRole("combobox", { name: "Role of Bob Smith" }).click();
    await window.getByRole("option", { name: "Admin" }).click();
    await window.getByRole("combobox", { name: "Role of Bob Smith" }).click();
    await window.getByRole("option", { name: "Member" }).click();
    await shot("13-users-admin-view");
    await window.getByRole("button", { name: "Actions for Bob Smith" }).click();
    await window.getByRole("menuitem", { name: "Remove from instance…" }).click();

    await expect(
      window.getByRole("alertdialog", { name: "Remove Bob Smith from Team server?" }),
    ).toBeVisible();

    await shot("14-remove-user");
    await window.getByRole("button", { name: "Remove Bob Smith" }).click();

    await expect(users.getByRole("listitem")).toHaveCount(2);

    await window.getByRole("button", { name: "Revoke invite for linus@example.com" }).click();

    await expect(window.getByRole("list", { name: "Pending invites" })).toHaveCount(0);
    await expect(window.getByRole("button", { name: "Actions for Ada Lovelace" })).toHaveCount(0);

    await signOut(window);
    await signIn(window, "bob@example.com");

    await expect(window.getByText(/No account on this instance uses this email/)).toBeVisible();
  });
});
