import type { Command, Reply } from "@chef/protocol";
import { expect, test, type Page } from "@playwright/test";

import { type PiFixture, withPiDesktop } from "./pi-fixture";
import { lastUserText, messageText, steps } from "./pi-model-server";

function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

async function completedRuns(window: Page, missionId: string) {
  let completed = 0;
  let cursor = 0;

  for (;;) {
    const reply = await request(window, { type: "thread", missionId, after: cursor });

    if (reply.type !== "thread-state") throw new Error("Expected thread replay");
    completed += reply.events.filter(
      (event) => event.type === "run-status" && event.status === "completed",
    ).length;

    if (reply.cursor >= reply.watermark) return completed;
    cursor = reply.cursor;
  }
}

async function openCompletedMission(pi: PiFixture) {
  const { window } = await pi.launch();
  await window.emulateMedia({ reducedMotion: "reduce" });
  const project = await request(window, { type: "create-project", name: "Steering", sources: [] });

  if (project.type !== "project-created") throw new Error("Expected a real empty Project");

  expect(project.snapshot.threadSettings).toEqual({
    approvalMode: "auto",
    generativeUi: "when-asked",
  });

  const account = project.snapshot.agentAccounts.find((item) => item.harnessId === "pi");

  if (!account) throw new Error("Expected the seeded Pi account");
  const started = await request(window, {
    type: "start-mission",
    projectId: project.projectId,
    agentAccountId: account.id,
    mode: "checkout",
    prompt: "Say hello",
    context: { mentions: [], attachmentIds: [] },
    model: null,
    effort: null,
    approvalMode: "auto",
  });

  if (started.type !== "mission-started") throw new Error("Expected a thread");
  const { missionId } = started;

  await expect.poll(() => completedRuns(window, missionId), { timeout: 20_000 }).toBe(1);

  await window.evaluate((id) => {
    location.hash = `/missions/${id}`;
  }, missionId);

  return { window, missionId };
}

test("A message sent while the agent works steers its running turn, with no queue and no Queue/Steer setting", async () => {
  test.setTimeout(120_000);
  await withPiDesktop(async (desktop, pi) => {
    pi.server.script("fixture:steer", () => ({
      chunks: ["Working ", { hold: "steer" }, "on it."],
    }));

    const { window, missionId } = await openCompletedMission(pi);
    const chat = window.getByRole("form", { name: "Send message", exact: true });
    const message = chat.getByLabel("Message", { exact: true });
    const stop = chat.getByRole("button", { name: "Stop agent", exact: true });

    await message.fill("fixture:steer Keep going");
    await message.press("Enter");
    await pi.server.waiting("steer");

    await expect(stop).toBeEnabled();
    await expect(message).toBeEditable();

    await message.fill("Use pnpm instead");

    await expect(chat.getByRole("button", { name: "Send message", exact: true })).toBeEnabled();
    await expect(chat.getByRole("button", { name: /^(Queue|Steer) message$/ })).toHaveCount(0);

    await desktop.screenshot(test.info().outputPath("composer-while-working.png"));
    await message.press("Enter");

    await expect(message).toHaveText("");
    await expect(
      window.getByRole("article", { name: "You message", exact: true }).last(),
    ).toContainText("Use pnpm instead");

    await expect(window.getByText(/Steered into/)).toHaveCount(0);
    await expect(window.getByRole("region", { name: /queued|waiting/ })).toHaveCount(0);
    await expect(stop).toBeEnabled();

    await desktop.screenshot(test.info().outputPath("steered-message.png"));
    pi.server.release("steer");

    await expect
      .poll(() => pi.server.conversationRequests().map((request) => lastUserText(request).trim()))
      .toContain("Use pnpm instead");

    await expect.poll(() => completedRuns(window, missionId), { timeout: 20_000 }).toBe(2);
    await expect(window.getByRole("region", { name: /queued|waiting/ })).toHaveCount(0);

    await window.evaluate(() => {
      location.hash = "/settings/behavior";
    });

    await expect(window.getByRole("group", { name: "Approve agent actions" })).toBeVisible();
    await expect(window.getByRole("group", { name: "While the agent is working" })).toHaveCount(0);

    await desktop.screenshot(test.info().outputPath("behavior-settings.png"));
  });
});

test("steering a working agent keeps its turn and its one chain of thought live: the guidance is an action of it, and the agent goes on in the same session", async () => {
  test.setTimeout(120_000);
  await withPiDesktop(async (desktop, pi) => {
    pi.server.script(
      "fixture:steer-cot",
      steps(
        {
          chunks: [{ reasoning: "Plan the install." }],
          toolCall: { name: "bash", arguments: { command: "echo planned" } },
        },
        {
          chunks: [{ reasoning: "Installing with npm." }, { hold: "mid" }],
          toolCall: { name: "bash", arguments: { command: "echo npm" } },
        },
      ),
    );

    const after = pi.server.script(
      "Use pnpm instead",
      steps(
        {
          toolCall: {
            name: "send_message",
            arguments: { text: "Switching to pnpm now." },
          },
        },
        { toolCall: { name: "bash", arguments: { command: "echo pnpm" } } },
        { text: "Switched to pnpm." },
      ),
    );

    const { window, missionId } = await openCompletedMission(pi);
    const chat = window.getByRole("form", { name: "Send message", exact: true });
    const message = chat.getByLabel("Message", { exact: true });
    const log = window.getByRole("log", { name: "Messages", exact: true });
    const traces = log.locator('[data-slot="run-trace"]');
    const trace = traces.last();
    const live = trace.locator('[data-slot="agent-trace-live"]');
    const worked = trace.getByRole("button", { name: /^Worked for / });
    const before = await traces.count();

    await message.fill("Install the dependencies fixture:steer-cot");
    await message.press("Enter");
    await pi.server.waiting("mid");

    await expect(live).toBeVisible();

    await message.fill("Use pnpm instead");
    await message.press("Enter");

    await expect(
      window.getByRole("article", { name: "You message", exact: true }).last(),
    ).toContainText("Use pnpm instead");

    await expect(traces).toHaveCount(before + 1);
    await expect(live).toBeVisible();
    await expect(worked).toHaveCount(0);

    await desktop.screenshot(test.info().outputPath("steered-live.png"));
    pi.server.release("mid");

    await expect(
      window.getByRole("article", { name: "Pi message", exact: true }).filter({
        hasText: "Switching to pnpm now.",
      }),
    ).toBeVisible({ timeout: 30_000 });

    await expect(
      window.getByRole("article", { name: "Pi message", exact: true }).last(),
    ).toContainText("Switched to pnpm.", { timeout: 30_000 });

    await expect(traces).toHaveCount(before + 1);
    await expect.poll(() => completedRuns(window, missionId), { timeout: 20_000 }).toBe(2);

    const order = await log.evaluate((node) =>
      Array.from(node.children).flatMap((child) => {
        if (child.getAttribute("data-slot") === "run-trace") return ["trace"];
        const text = child.textContent ?? "";

        if (text.includes("Use pnpm instead")) return ["steer"];
        if (text.includes("Switching to pnpm now.")) return ["ack"];
        if (text.includes("Switched to pnpm.")) return ["reply"];

        return [];
      }),
    );

    expect(order.slice(-4)).toEqual(["trace", "steer", "ack", "reply"]);
    await expect(log.getByText(/Steered into/)).toHaveCount(0);

    await worked.click();

    const titles = await trace
      .locator('[data-slot="agent-trace-step"]')
      .evaluateAll((rows) =>
        rows.map((row) => row.querySelector("span.font-medium")?.textContent?.trim() ?? ""),
      );

    const steered = titles.indexOf("You steered");

    expect(steered).toBeGreaterThan(0);
    expect(titles.slice(steered + 1)).toContain("Ran a command");
    await expect(trace).toContainText("echo pnpm");

    const resumed = after.requests[0]!;

    expect(resumed.messages.some((item) => messageText(item).includes("fixture:steer-cot"))).toBe(
      true,
    );

    expect(resumed.messages.filter((item) => item.role === "tool").length).toBeGreaterThanOrEqual(
      2,
    );

    await desktop.screenshot(test.info().outputPath("steered-done.png"));
  });
});
