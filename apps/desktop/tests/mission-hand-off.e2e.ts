import { expect, test } from "@playwright/test";

import { choosePi, withPiDesktop } from "./pi-fixture";
import { lastUserText, messageText, type PiModelRequest } from "./pi-model-server";

const systemOf = (request: PiModelRequest) =>
  request.messages
    .filter((message) => message.role === "system" || message.role === "developer")
    .map(messageText)
    .join("\n");

const persona = /You are (Lead|Dev|Reviewer|Dr\. Eggbot), /;

test("the composers never pick an agent, so a mission from the home composer has no agent; right-clicking the mission and choosing Hand off gives it to an agent who answers from then on, shows the change in the mission and the agent's chat, and hands it back to No agent", async () => {
  test.setTimeout(120_000);
  await withPiDesktop(async (desktop, pi) => {
    pi.server.script(
      (request) =>
        request.kind === "conversation" &&
        !persona.test(systemOf(request)) &&
        lastUserText(request).includes("fixture:hand-off"),
      () => ({ text: "Pi stocked the larder." }),
    );

    pi.server.script(
      (request) =>
        request.kind === "conversation" &&
        systemOf(request).includes("You are Reviewer, ") &&
        lastUserText(request).includes("And the cellar?"),
      () => ({ reasoning: "Counting the bottles on each rack.", text: "The cellar is dry." }),
    );

    pi.server.script(
      (request) =>
        request.kind === "conversation" &&
        !persona.test(systemOf(request)) &&
        lastUserText(request).includes("Back to you"),
      () => ({ text: "Pi is back." }),
    );

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });

    const created = await window.evaluate(() =>
      globalThis.window.chef.request({ type: "create-project", name: "Larder", sources: [] }),
    );

    if (created.type !== "project-created") throw new Error("Expected a real Project");
    await window.getByRole("link", { name: "New mission", exact: true }).click();
    await choosePi(window);

    const agentControls = window.locator(
      '[role="button"][aria-label^="Agent: "], button[aria-label^="Agent: "], a[aria-label^="Agent: "], [role="img"][aria-label^="Agent: "]',
    );

    await expect(window.getByRole("form", { name: "New mission", exact: true })).toBeVisible();
    await expect(agentControls).toHaveCount(0);

    await window.getByRole("combobox", { name: "Prompt", exact: true }).click();
    await window.keyboard.type("stock the larder fixture:hand-off");
    await window.getByRole("button", { name: "Start mission", exact: true }).click();

    await expect(window.getByRole("article", { name: "Pi message", exact: true })).toContainText(
      "Pi stocked the larder.",
      { timeout: 30_000 },
    );

    const missionId = new URL(window.url()).hash.split("/").at(-1)?.split("?")[0];

    if (!missionId) throw new Error("Expected the mission route");

    const message = window.getByRole("combobox", { name: "Message", exact: true });
    const header = window
      .locator("header")
      .filter({ has: window.getByRole("heading", { level: 1 }) });

    const row = window
      .getByRole("navigation", { name: "Main", exact: true })
      .locator(`a[href$="/missions/${missionId}"]`);

    await expect(agentControls).toHaveCount(0);
    await expect(message).toHaveAttribute("aria-placeholder", /^Write a message…/);
    await expect(header.getByText("No agent", { exact: true })).toBeVisible();

    const choices = window.getByRole("menuitemradio");
    const handOff = async (name: string) => {
      await row.click({ button: "right" });
      await window.getByRole("menuitem", { name: "Hand off", exact: true }).click();

      await expect(choices.first()).toBeVisible();

      await choices.filter({ hasText: new RegExp(`^${name}`) }).click();

      await expect(window.getByRole("menu")).toHaveCount(0);
    };

    await row.click({ button: "right" });
    await window.getByRole("menuitem", { name: "Hand off", exact: true }).click();

    await expect(choices.filter({ hasText: /^No agent/ })).toHaveAttribute("aria-checked", "true");
    await expect(choices.filter({ hasText: /^Reviewer/ })).toHaveAttribute("aria-checked", "false");
    await expect(choices.filter({ hasText: /^Dev/ })).toBeVisible();
    await expect(window.locator('[role="menuitemradio"][aria-checked="true"]')).toHaveCount(1);

    await window.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );

    await desktop.screenshot(test.info().outputPath("hand-off-menu.png"));
    await choices.filter({ hasText: /^Reviewer/ }).click();

    await expect(window.getByRole("menu")).toHaveCount(0);

    await expect(row).toHaveAccessibleName(/, owned by Reviewer$/);
    await expect(header.getByRole("link", { name: "Owner: Reviewer", exact: true })).toBeVisible();
    await expect(
      window.getByRole("note").filter({ hasText: "You handed this mission to Reviewer" }),
    ).toBeVisible();

    await expect(agentControls).toHaveCount(0);
    await expect(message).toHaveAttribute("aria-placeholder", /^Message Reviewer…/);
    await expect(
      window.getByRole("article", { name: "Reviewer message", exact: true }),
    ).toHaveCount(0);

    await message.click();
    await window.keyboard.type("And the cellar?");
    await window.keyboard.press("Enter");

    const reply = window.getByRole("article", { name: "Reviewer message", exact: true });

    await expect(reply).toContainText("The cellar is dry.", { timeout: 30_000 });
    await expect(
      window.getByRole("region", { name: "Reviewer activity", exact: true }),
    ).toBeVisible();

    await window.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );

    await desktop.screenshot(test.info().outputPath("hand-off-thread.png"));

    await header.getByRole("link", { name: "Owner: Reviewer", exact: true }).click();

    await expect(
      window.getByRole("heading", { level: 1, name: "Reviewer", exact: true }),
    ).toBeVisible();

    await expect(
      window.getByRole("note").filter({ hasText: /^You handed .+ to Reviewer$/ }),
    ).toBeVisible();

    await desktop.screenshot(test.info().outputPath("hand-off-agent-chat.png"));
    await row.click();
    await handOff("No agent");

    await expect(row).not.toHaveAccessibleName(/owned by/);
    await expect(header.getByText("No agent", { exact: true })).toBeVisible();
    await expect(
      window.getByRole("note").filter({ hasText: "You handed this mission to No agent" }),
    ).toBeVisible();

    await message.click();
    await window.keyboard.type("Back to you");
    await window.keyboard.press("Enter");

    await expect(
      window.getByRole("article", { name: "Pi message", exact: true }).last(),
    ).toContainText("Pi is back.", { timeout: 30_000 });

    expect(
      pi.server
        .conversationRequests()
        .filter((request) => lastUserText(request).includes("And the cellar?"))
        .every((request) => systemOf(request).includes("You are Reviewer, ")),
      "the agent the mission was handed to answers it",
    ).toBe(true);
  });
});
