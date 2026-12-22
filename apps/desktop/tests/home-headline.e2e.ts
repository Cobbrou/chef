import { expect, test } from "@playwright/test";

import { withDesktop } from "./desktop-fixture";

test("the home headline follows the local time and only changes when the page is shown again", async () => {
  test.setTimeout(90_000);
  await withDesktop(async (desktop) => {
    const window = await desktop.launch();
    const headline = window
      .getByRole("region", { name: "New mission", exact: true })
      .getByRole("heading", { level: 1 });

    const tabs = window.getByRole("tablist", { name: "Open pages" });
    const reopenAt = async (hour: number) => {
      await window.getByRole("link", { name: "Drafts", exact: true }).click();

      await expect(headline).toBeHidden();

      await window.clock.setFixedTime(new Date(2026, 5, 15, hour));
      await tabs.getByRole("tab", { name: "New mission", exact: true }).click();

      await expect(headline).toBeVisible();
    };

    await expect(headline).toBeVisible();

    await window.evaluate(() => {
      Math.random = () => 0;
    });

    await reopenAt(8);

    await expect(headline).toContainText("What's for breakfast");

    await window.clock.setFixedTime(new Date(2026, 5, 15, 19));
    await window.getByLabel("Prompt", { exact: true }).fill("Bake a cake");

    await expect(headline).toContainText("What's for breakfast");

    await reopenAt(19);

    await expect(headline).toContainText("What's for dinner");
    await expect(window.getByLabel("Prompt", { exact: true })).toHaveText("Bake a cake");
  });
});
