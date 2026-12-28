import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { Command, Reply } from "@chef/protocol";
import { expect, test } from "@playwright/test";
import type { Page } from "playwright";

import { choosePi, withPiDesktop } from "./pi-fixture";
import { lastToolResult, type PiReply } from "./pi-model-server";

const secret = "sk_test_p4ntry-basil-9412";

async function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

async function filesWith(directory: string, text: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const found: string[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);

    if ((await readFile(file)).includes(text)) found.push(file);
  }

  return found;
}

test("an agent asks for an API key in a secure form, uses it in a command without seeing it, and the user deletes it in Settings", async () => {
  test.setTimeout(150_000);
  await withPiDesktop(async (desktop, pi) => {
    const prompt = "fixture:credential";
    const sentToModel: string[] = [];

    pi.server.script(prompt, (sent, step): PiReply => {
      sentToModel.push(JSON.stringify(sent));

      if (step === 0)
        return {
          toolCall: {
            name: "request_credential",
            arguments: {
              reason: "To list this month’s invoices in your billing account.",
              credentials: [{ name: "BILLING_API_KEY", label: "Billing API key" }],
            },
          },
        };

      if (step === 1)
        return {
          toolCall: {
            name: "bash",
            arguments: { command: 'echo "length ${#BILLING_API_KEY}, key $BILLING_API_KEY"' },
          },
        };

      return { text: `Result: ${lastToolResult(sent)?.trim()}` };
    });

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1280, 900);
    await request(window, { type: "create-project", name: "Billing", sources: [] });
    await window.getByRole("link", { name: "New mission", exact: true }).click();
    const form = window.getByRole("form", { name: "New mission", exact: true });

    await choosePi(window, form);
    await form.getByLabel("Prompt", { exact: true }).fill(prompt);
    await form.getByRole("button", { name: "Start mission", exact: true }).click();

    const card = window.getByRole("region", { name: "The agent needs a credential", exact: true });
    const audience = card.getByRole("combobox", { name: "Available to this agent only" });
    const input = card.getByLabel("Billing API key", { exact: true });

    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card).toContainText("To list this month’s invoices in your billing account.");
    await expect(input).toHaveAttribute("type", "password");

    await card.getByRole("button", { name: "Save", exact: true }).click();

    await expect(card.getByRole("alert")).toHaveText(
      "Enter the Billing API key, or deny this request.",
    );

    await expect(input).toBeFocused();

    await input.fill("abc");
    await input.press("Enter");

    await expect(card.getByRole("alert")).toContainText("too short");

    await input.fill(secret);

    await expect(card.getByRole("alert")).toHaveCount(0);

    await expect(audience).toBeVisible();

    await window.screenshot({ path: test.info().outputPath("credential-form.png") });
    await card.screenshot({ path: test.info().outputPath("credential-card.png") });
    await window.emulateMedia({ colorScheme: "dark" });
    await card.screenshot({ path: test.info().outputPath("credential-dark.png") });
    await window.emulateMedia({ colorScheme: "light" });
    await input.press("Enter");

    await expect(
      window.getByRole("article", { name: "Pi message", exact: true }).last(),
    ).toContainText(`Result: length ${secret.length}, key [hidden: BILLING_API_KEY]`, {
      timeout: 20_000,
    });

    await expect(card).toHaveCount(0);

    expect(sentToModel.join("\n")).not.toContain(secret);
    expect(await filesWith(desktop.dataDirectory, secret)).toEqual([]);

    await window.evaluate(() => {
      location.hash = "/settings/credentials";
    });

    const saved = window.getByRole("list", { name: "Credentials", exact: true });

    await expect(saved.getByRole("listitem")).toContainText("Billing API key");
    await expect(saved.getByRole("listitem")).toContainText("Only Pi");

    await window.screenshot({ path: test.info().outputPath("credentials-settings.png") });

    await saved.getByRole("button", { name: "Delete Billing API key", exact: true }).click();
    await window
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(window.getByText("No credentials yet", { exact: true })).toBeVisible();
  });
});
