import type { Command, Reply } from "@chef/protocol";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "playwright";

import { withDesktop } from "./desktop-fixture";
import {
  failBeforeStream,
  lastUserText,
  startPiModelServer,
  type PiModelRequest,
} from "./pi-model-server";

async function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

const personalKey = "sk-personal-e2e";
const workKey = "sk-work-e2e";
const quota = failBeforeStream("You have reached your usage limit for this plan.", 403);

const question = (sent: PiModelRequest) =>
  /(First|Second|Third) question/.exec(lastUserText(sent))?.[0] ?? null;

function labRow(window: Page) {
  return window
    .getByRole("region", { name: "Model providers", exact: true })
    .getByRole("list", { name: "Model providers", exact: true })
    .getByRole("listitem", { name: "Local Lab", exact: true });
}

async function addLabKey(window: Page, key: string, signedIn: string) {
  const lab = labRow(window);

  await lab.getByRole("button", { name: "Add API key for Local Lab", exact: true }).click();
  await lab.getByLabel("Enter API key", { exact: true }).fill(key);
  await lab.getByRole("button", { name: "Continue", exact: true }).click();

  await expect(lab).toContainText(signedIn, { timeout: 20_000 });
}

async function chooseLabModel(window: Page, form: Locator, account: string) {
  await form.getByRole("button", { name: /^Model: / }).click();
  const picker = window.getByRole("dialog", { name: "Choose model", exact: true });

  await picker.getByRole("button", { name: `Local Lab · ${account}`, exact: true }).click();
  await picker.getByRole("option", { name: /^Lab Model/ }).click();

  await expect(form.getByRole("button", { name: /^Model: / })).toHaveAccessibleName(
    `Model: Local Lab · ${account}, Lab Model`,
  );

  await expect(form.getByRole("button", { name: /^Model: / })).toContainText(
    `Lab Model · ${account}`,
  );
}

test("a prompt can move to another signed-in account when the current one reaches its quota", async () => {
  test.setTimeout(240_000);
  const exhausted = new Set<string>();
  const server = await startPiModelServer({
    respond: (sent) =>
      sent.authorization !== null && exhausted.has(sent.authorization)
        ? quota.turn
        : { text: `Answered: ${question(sent)}` },
  });

  await withDesktop(async (desktop) => {
    await server.writeModelsJson(desktop.dataDirectory, {
      provider: "local",
      name: "Local Lab",
      models: [{ id: "lab-model", name: "Lab Model" }],
    });

    const window = await desktop.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await window.evaluate(() => {
      location.hash = "/settings/models/connections";
    });

    await window
      .getByRole("region", { name: "Model providers", exact: true })
      .getByLabel("Search providers", { exact: true })
      .fill("Local Lab");

    await addLabKey(window, personalKey, "1 account signed in");
    await addLabKey(window, workKey, "2 accounts signed in");

    const signedIn = labRow(window).getByRole("list", { name: "Local Lab accounts", exact: true });

    await expect(signedIn.getByRole("listitem")).toHaveText([/^Pi/, /^Account 2/]);
    await expect(window.getByRole("list", { name: "Accounts", exact: true })).toHaveCount(0);
    await expect(window.locator("body")).not.toContainText(workKey, { useInnerText: true });

    await desktop.screenshot(test.info().outputPath("two-accounts.png"));

    for (const [from, to] of [
      ["Pi", "Personal"],
      ["Account 2", "Work"],
    ] as const) {
      const line = signedIn.getByRole("listitem", { name: from, exact: true });

      await line.getByRole("button", { name: `Rename ${from}`, exact: true }).click();
      await line.getByLabel(`Name for ${from}`, { exact: true }).fill(to);
      await line.getByLabel(`Name for ${from}`, { exact: true }).press("Enter");

      await expect(
        signedIn
          .getByRole("listitem", { name: to, exact: true })
          .getByRole("button", { name: `Rename ${to}`, exact: true }),
      ).toBeFocused();
    }

    await expect(signedIn.getByRole("listitem")).toHaveText([/^Personal/, /^Work/]);

    const snapshot = await request(window, { type: "snapshot" });

    if (snapshot.type !== "snapshot") throw new Error("Expected a snapshot");
    const workId = snapshot.snapshot.agentAccounts.find((item) => item.name === "Work")?.id;

    expect(snapshot.snapshot.agentAccounts.map((item) => item.name)).toEqual(["Personal", "Work"]);

    const created = await request(window, { type: "create-project", name: "Pantry", sources: [] });

    if (created.type !== "project-created") throw new Error("Expected a real Project");
    await window.evaluate(() => {
      location.hash = "/";
    });

    await window.getByRole("link", { name: "New mission", exact: true }).first().click();
    const start = window.getByRole("form", { name: "New mission", exact: true });

    await chooseLabModel(window, start, "Personal");
    await start.getByLabel("Prompt", { exact: true }).fill("First question");
    await start.getByRole("button", { name: "Start thread", exact: true }).click();

    await expect(window).toHaveURL(/#\/missions\//);

    const thread = window.getByRole("region", { name: "Mission thread", exact: true });

    await expect(thread.getByRole("article", { name: "Pi message", exact: true })).toContainText(
      "Answered: First question",
      { timeout: 20_000 },
    );

    const chat = window.getByRole("form", { name: "Send message", exact: true });

    await expect(chat.getByRole("button", { name: /^Model: / })).toHaveAccessibleName(
      "Model: Local Lab · Personal, Lab Model",
    );

    exhausted.add(`Bearer ${personalKey}`);
    await chat.getByLabel("Message", { exact: true }).fill("Second question");
    await chat.getByRole("button", { name: "Send message", exact: true }).click();

    await expect(
      thread.getByRole("alert").getByRole("heading", { name: "Response failed", exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    await chooseLabModel(window, chat, "Work");
    await desktop.screenshot(test.info().outputPath("switch-account.png"));
    await chat.getByLabel("Message", { exact: true }).fill("Third question");
    await chat.getByRole("button", { name: "Send message", exact: true }).click();

    await expect(
      thread.getByRole("article", { name: "Pi message", exact: true }).last(),
    ).toContainText("Answered: Third question", { timeout: 20_000 });

    const turns = server.conversationRequests().map((sent) => ({
      prompt: question(sent),
      authorization: sent.authorization,
      status: sent.status,
      remembers: sent.messages.some(
        (message) => message.role === "user" && JSON.stringify(message).includes("First question"),
      ),
    }));

    expect(turns).toEqual([
      {
        prompt: "First question",
        authorization: `Bearer ${personalKey}`,
        status: 200,
        remembers: true,
      },
      {
        prompt: "Second question",
        authorization: `Bearer ${personalKey}`,
        status: 403,
        remembers: true,
      },
      {
        prompt: "Third question",
        authorization: `Bearer ${workKey}`,
        status: 200,
        remembers: true,
      },
    ]);

    const after = await request(window, { type: "snapshot" });

    if (after.type !== "snapshot") throw new Error("Expected a snapshot");

    expect(after.snapshot.missions.map((mission) => mission.agentAccountId)).toEqual([workId]);

    await window.reload();

    await expect(
      window
        .getByRole("form", { name: "Send message", exact: true })
        .getByRole("button", { name: /^Model: / }),
    ).toHaveAccessibleName("Model: Local Lab · Work, Lab Model", { timeout: 20_000 });

    await desktop.screenshot(test.info().outputPath("thread-on-work.png"));

    await window.evaluate(() => {
      location.hash = "/settings/models/connections";
    });

    await window
      .getByRole("region", { name: "Model providers", exact: true })
      .getByLabel("Search providers", { exact: true })
      .fill("Local Lab");

    await signedIn
      .getByRole("button", { name: "Disconnect Work from Local Lab", exact: true })
      .click();

    await expect(signedIn.getByRole("listitem")).toHaveText([/^Personal/], { timeout: 20_000 });

    const disconnected = await request(window, { type: "snapshot" });

    if (disconnected.type !== "snapshot") throw new Error("Expected a snapshot");

    expect(disconnected.snapshot.agentAccounts.map((item) => item.name)).toEqual(["Personal"]);
    expect(disconnected.snapshot.missions.map((mission) => mission.agentAccountId)).toEqual([
      disconnected.snapshot.agentAccounts[0]!.id,
    ]);
  }).finally(() => server.close());
});
