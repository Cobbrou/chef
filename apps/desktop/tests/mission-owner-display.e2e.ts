import { expect, test, type Page } from "@playwright/test";

import { choosePi, withPiDesktop } from "./pi-fixture";
import { lastUserText } from "./pi-model-server";

const settled = (window: Page) =>
  window.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running"),
  );

const request = async (window: Page, command: Parameters<Window["chef"]["request"]>[0]) =>
  window.evaluate((sent) => globalThis.window.chef.request(sent), command);

test("a mission's sidebar row and header show its owner agent, open the owner's page, and follow the owner live when it is renamed or archived", async () => {
  test.setTimeout(120_000);
  await withPiDesktop(async (desktop, pi) => {
    pi.server.script(
      (sent) => sent.kind === "conversation" && lastUserText(sent).includes("fixture:owner-row"),
      () => ({ text: "Shelves sorted." }),
    );

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });

    const created = await request(window, { type: "create-project", name: "Pantry", sources: [] });

    if (created.type !== "project-created") throw new Error("Expected a real Project");

    const listed = await request(window, { type: "list-bots" });

    if (listed.type !== "bots") throw new Error("Expected the agents");
    const dev = listed.bots.find((bot) => bot.name === "Dev");

    if (!dev) throw new Error("Expected the Dev agent");

    await window.getByRole("link", { name: "New mission", exact: true }).click();
    await choosePi(window);

    const composer = window.getByRole("form", { name: "New mission", exact: true });
    const picker = composer.getByRole("button", { name: /^Agent: / });

    await picker.click();
    await window.getByRole("menuitemradio", { name: /^Dev/ }).click();

    await expect(picker).toHaveAccessibleName("Agent: Dev");

    await window.getByRole("combobox", { name: "Prompt", exact: true }).click();
    await window.keyboard.type("sort the shelves fixture:owner-row");
    await window.getByRole("button", { name: "Start mission", exact: true }).click();

    await expect(window.getByRole("article", { name: "Dev message", exact: true })).toContainText(
      "Shelves sorted.",
      { timeout: 30_000 },
    );

    const missionId = new URL(window.url()).hash.split("/").at(-1)?.split("?")[0];

    if (!missionId) throw new Error("Expected the mission route");

    const longName =
      "Sort every shelf in the pantry by expiry date and label the jars that have no lid";

    await request(window, { type: "rename-mission", missionId, name: longName });

    const sidebar = window.getByRole("navigation", { name: "Main", exact: true });
    const row = sidebar.locator(`a[href$="/missions/${missionId}"]`);
    const rowAvatar = row.locator('[data-slot="agent-avatar"]');
    const header = window
      .locator("header")
      .filter({ has: window.getByRole("heading", { level: 1, name: longName }) });

    const owner = header.getByRole("link", { name: "Owner: Dev", exact: true });

    await expect(row).toHaveAccessibleName(`${longName}, owned by Dev`);
    await expect(row).toHaveAccessibleDescription(/Owned by Dev/);
    await expect(rowAvatar).toBeVisible();
    await expect(owner).toBeVisible();
    await expect(owner).toContainText("Dev");

    const [rowBox, avatarBox] = await Promise.all([row.boundingBox(), rowAvatar.boundingBox()]);

    if (!rowBox || !avatarBox) throw new Error("Expected the row laid out");

    expect(avatarBox.y).toBeGreaterThanOrEqual(rowBox.y);
    expect(avatarBox.y + avatarBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height);
    expect(rowBox.height, "a long mission name keeps the row on one line").toBeLessThanOrEqual(32);

    await settled(window);
    await desktop.screenshot(test.info().outputPath("mission-owner-row-and-header.png"));

    await row.hover();

    await expect(window.getByText(/^Owned by Dev · /)).toBeVisible();

    await desktop.screenshot(test.info().outputPath("mission-owner-row-tooltip.png"));
    await window.mouse.move(0, 0);

    await owner.click();

    await expect(window.getByRole("heading", { level: 1, name: "Dev", exact: true })).toBeVisible();
    expect(window.url()).toContain(`/agents/${dev.id}`);

    await row.click();

    const longAgent = "Dev the pantry keeper who never leaves a jar without a label";

    await request(window, { type: "update-bot", botId: dev.id, name: longAgent });

    await expect(row).toHaveAccessibleName(`${longName}, owned by ${longAgent}`);

    const renamed = header.getByRole("link", { name: `Owner: ${longAgent}`, exact: true });

    await expect(renamed).toBeVisible();

    const [ownerBox, details] = await Promise.all([
      renamed.boundingBox(),
      header.getByRole("button", { name: "Mission details", exact: true }).boundingBox(),
    ]);

    if (!ownerBox || !details) throw new Error("Expected the header laid out");

    expect(ownerBox.x + ownerBox.width, "a long agent name stays left of ⋯").toBeLessThanOrEqual(
      details.x,
    );

    expect(
      Math.abs(ownerBox.y + ownerBox.height / 2 - (details.y + details.height / 2)),
    ).toBeLessThanOrEqual(1);

    await window.getByRole("button", { name: "Toggle sidebar" }).click();

    await expect(window.getByText("chef.")).toBeHidden();
    await expect(renamed).toBeVisible();

    await window.getByRole("button", { name: "Toggle sidebar" }).click();

    await expect(window.getByText("chef.")).toBeVisible();

    await request(window, { type: "archive-bot", botId: dev.id, archived: true });

    await expect(row).toHaveAccessibleName(longName);
    await expect(rowAvatar).toHaveCount(0);
    await expect(header.getByRole("link", { name: /^Owner: / })).toHaveCount(0);
    await expect(header.getByText("No agent", { exact: true })).toBeVisible();

    await settled(window);
    await desktop.screenshot(test.info().outputPath("mission-no-owner.png"));
  });
});
