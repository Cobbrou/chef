import { expect, test } from "@playwright/test";

import { choosePi, withPiDesktop } from "./pi-fixture";
import { lastToolResult, lastUserText, type PiModelRequest } from "./pi-model-server";

const asked = (tag: string) => (request: PiModelRequest) =>
  request.kind === "conversation" && lastUserText(request).includes(tag);

test("sub-agents started in a turn show live in the thread with their task, latest step and time, then their answers reach the agent", async () => {
  test.setTimeout(120_000);
  await withPiDesktop(async (_desktop, pi) => {
    const prompt = "fixture:subagents";
    const shelf = "Read the labels on the pantry shelf. [task:shelf]";
    const jars = "Count the jars in the pantry. [task:jars]";

    pi.server.script(asked("[task:shelf]"), (_request, step) =>
      step === 0
        ? {
            chunks: [
              { reasoning: "Which shelf holds the labels?" },
              { hold: "shelf" },
              "Labels: jam, honey.",
            ],
          }
        : undefined,
    );

    pi.server.script(asked("[task:jars]"), () => ({ text: "Twelve jars." }));

    pi.server.script(asked(prompt), (request, step) =>
      step === 0
        ? {
            toolCall: {
              name: "run_subagents",
              arguments: {
                tasks: [
                  { task: shelf, readOnly: true },
                  { task: jars, readOnly: true },
                ],
              },
            },
          }
        : {
            text: lastToolResult(request)?.includes("Twelve jars.")
              ? "Both sub-agents reported back."
              : "A sub-agent's answer is missing.",
          },
    );

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await window.getByRole("link", { name: "New mission", exact: true }).click();
    const form = window.getByRole("form", { name: "New mission", exact: true });

    await choosePi(window, form);
    await form.getByLabel("Prompt", { exact: true }).fill(prompt);
    await form.getByRole("button", { name: "Start mission", exact: true }).click();

    await pi.server.waiting("shelf");

    const transcript = window.getByRole("log", { name: "Messages", exact: true });
    const started = transcript.getByRole("region", { name: "Started 2 sub-agents", exact: true });
    const shelfRow = started.getByRole("button", { name: /\[task:shelf\]/ });
    const jarsRow = started.getByRole("button", { name: /\[task:jars\]/ });

    await expect(shelfRow).toContainText("Thinking");
    await expect(shelfRow).toContainText("In progress");
    await expect(shelfRow).toContainText(/\d+s/);
    await expect(jarsRow).toContainText("Completed");

    await window.screenshot({ path: test.info().outputPath("subagents-running.png") });

    await shelfRow.click();

    const panel = window.getByRole("complementary", { name: "Sub-agent", exact: true });

    await expect(panel.getByText(shelf, { exact: true }).first()).toBeVisible();
    await expect(panel.getByText("Tools: Read, Grep, Glob", { exact: true })).toBeVisible();
    await expect(panel.getByText("Thinking", { exact: true })).toBeVisible();

    await window.screenshot({ path: test.info().outputPath("subagent-panel.png") });

    pi.server.release("shelf");

    await expect(shelfRow).toContainText("Completed", { timeout: 20_000 });
    await expect(
      window.getByRole("article", { name: "Pi message", exact: true }).last(),
    ).toContainText("Both sub-agents reported back.", { timeout: 20_000 });
  });
});
