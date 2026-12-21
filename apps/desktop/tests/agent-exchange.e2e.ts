import type { Command, Reply } from "@chef/protocol";
import { expect, test, type Page } from "@playwright/test";

import { withPiDesktop } from "./pi-fixture";
import { messageText, type PiModelRequest, type PiTurn } from "./pi-model-server";

const systemOf = (request: PiModelRequest) =>
  request.messages
    .filter((message) => message.role === "system" || message.role === "developer")
    .map(messageText)
    .join("\n");

const speaks = (name: string) => (request: PiModelRequest) =>
  request.kind === "conversation" && systemOf(request).includes(`You are ${name}, `);

const lastPrompt = (request: PiModelRequest) =>
  messageText(request.messages.findLast((message) => message.role === "user"));

function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

test("messages between two agents show as one collapsed line in the chat, and open in place by keyboard and pointer to show each message with its sender and recipient", async () => {
  test.setTimeout(180_000);
  await withPiDesktop(async (desktop, pi) => {
    const hinge = "fixture:exchange Is the pantry hinge safe?";
    const shelves = "fixture:exchange Are the shelves level too?";

    const leadTurns: PiTurn[] = [
      { toolCall: { name: "message_agent", arguments: { agent: "Reviewer", message: hinge } } },
      { toolCall: { name: "message_agent", arguments: { agent: "Reviewer", message: shelves } } },
      { text: "I sent Reviewer two questions." },
    ];

    pi.server.script(
      (sent) => speaks("Lead")(sent) && lastPrompt(sent).includes("fixture:ask-twice"),
      (_sent, step) => leadTurns[step],
    );

    pi.server.script(
      (sent) => speaks("Reviewer")(sent) && lastPrompt(sent).includes("fixture:exchange"),
      () => ({ text: "Noted." }),
    );

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });

    const snapshot = await request(window, { type: "snapshot" });

    if (snapshot.type !== "snapshot") throw new Error("Expected a snapshot");
    const lead = snapshot.snapshot.bots.find((bot) => bot.name === "Lead");

    if (!lead) throw new Error("Expected the starter agents");

    await window.evaluate((id) => {
      location.hash = `/agents/${id}`;
    }, lead.id);

    const form = window.getByRole("form", { name: "Message Lead", exact: true });

    await form.getByLabel("Message", { exact: true }).click();
    await window.keyboard.type("Ask Reviewer two things. fixture:ask-twice");
    await window.keyboard.press("Enter");

    const transcript = window.getByRole("log", { name: "Messages", exact: true });

    await expect(transcript.getByText("I sent Reviewer two questions.")).toBeVisible({
      timeout: 30_000,
    });

    const line = transcript.getByRole("button", {
      name: "2 messages between Lead and Reviewer",
      exact: true,
    });

    await expect(line).toHaveAttribute("aria-expanded", "false");
    await expect(transcript.locator('[data-slot="agent-exchange"]')).toHaveCount(1);
    await expect(transcript.getByText("Is the pantry hinge safe?")).toHaveCount(0);
    await expect(
      transcript.getByRole("article", { name: "You message", exact: true }),
    ).toContainText("Ask Reviewer two things.");

    await window.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );

    await desktop.screenshot(test.info().outputPath("agent-exchange-collapsed.png"));

    await line.focus();
    await window.keyboard.press("Enter");

    await expect(line).toHaveAttribute("aria-expanded", "true");
    await expect(line).toBeFocused();

    const messages = transcript
      .getByRole("list", { name: "2 messages between Lead and Reviewer", exact: true })
      .getByRole("listitem");

    await expect(messages).toHaveCount(2);
    await expect(messages.nth(0)).toContainText("Lead");
    await expect(messages.nth(0)).toContainText("Reviewer");
    await expect(messages.nth(0)).toContainText(hinge);
    await expect(messages.nth(1)).toContainText(shelves);
    await expect(messages.nth(0).locator("time")).toHaveCount(1);
    await expect(
      messages.nth(0).getByRole("link", { name: "Reviewer", exact: true }),
    ).toBeVisible();

    await window.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );

    await desktop.screenshot(test.info().outputPath("agent-exchange-expanded.png"));

    await line.click();

    await expect(line).toHaveAttribute("aria-expanded", "false");
    await expect(messages).toHaveCount(0);

    await line.click();

    await expect(messages).toHaveCount(2);
  });
});
