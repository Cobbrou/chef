import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Command, Reply } from "@chef/protocol";
import { expect, test } from "@playwright/test";
import type { Page } from "playwright";

import { type DesktopFixture, withDesktop } from "./desktop-fixture";
import { createTeam, piAccount, type PiFixture, withPiDesktop } from "./pi-fixture";
import {
  lastToolResult,
  lastUserText,
  type PiModelRequest,
  startPiModelServer,
} from "./pi-model-server";
import { pointConnectorsAt, startSearchMcpServer } from "./search-mcp-server";
import { openAgentWork } from "./thinking";

async function request(window: Page, command: Command): Promise<Reply> {
  return window.evaluate((value) => globalThis.window.chef.request(value), command);
}

const search = { toolCall: { name: "web_search", arguments: { query: "pierogi" } } };

async function startMission(
  window: Page,
  agentAccountId: string,
  prompt: string,
  approvalMode: "ask" | "auto" | "yolo" = "auto",
) {
  const started = await request(window, {
    type: "start-mission",
    projectId: null,
    agentAccountId,
    mode: "checkout",
    prompt,
    context: { mentions: [], attachmentIds: [] },
    model: null,
    effort: null,
    approvalMode,
  });

  if (started.type !== "mission-started")
    throw new Error(`Expected a mission: ${JSON.stringify(started)}`);

  await window.evaluate((id) => {
    location.hash = `/missions/${id}`;
  }, started.missionId);
}

const turns = (pi: PiFixture, prompt: string): PiModelRequest[] =>
  pi.server.conversationRequests().filter((sent) => lastUserText(sent).includes(prompt));

async function answered(pi: PiFixture, prompt: string, count: number) {
  await expect.poll(() => turns(pi, prompt).length, { timeout: 30_000 }).toBe(count);

  return turns(pi, prompt).at(-1)!;
}

const consentCard = (window: Page) =>
  window.getByRole("region", { name: "Turn on web search", exact: true });

const reply = (window: Page, text: string) =>
  expect(window.getByRole("article", { name: "Agent message", exact: true }).last()).toContainText(
    text,
    { timeout: 30_000 },
  );

async function withSearch(
  run: (
    desktop: DesktopFixture,
    pi: PiFixture,
    exa: Awaited<ReturnType<typeof startSearchMcpServer>>,
    keenable: Awaited<ReturnType<typeof startSearchMcpServer>>,
  ) => Promise<void>,
) {
  const exa = await startSearchMcpServer();
  const keenable = await startSearchMcpServer(["search_web_pages", "fetch_page_content"]);

  await withPiDesktop(async (desktop, pi) => {
    await pointConnectorsAt(
      desktop.directory,
      new Map([
        ["exa", exa.url],
        ["keenable", keenable.url],
      ]),
    );

    await run(desktop, pi, exa, keenable);
  }).finally(() => Promise.all([exa.close(), keenable.close()]));
}

test("The first search asks in every approval mode, sends nothing before Turn on, then answers in the same turn", async () => {
  test.setTimeout(150_000);

  await withSearch(async (desktop, pi, exa) => {
    pi.server.enqueue(search, { text: "Found it." });

    const { window, account } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await startMission(window, account.id, "Look up pierogi", "yolo");

    const card = consentCard(window);

    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText("Exa, a third party");
    await expect(card).toContainText("training its models");
    await expect(card.getByRole("link", { name: "Exa privacy policy" })).toHaveAttribute(
      "href",
      "https://exa.ai/privacy-policy",
    );

    expect(exa.requests()).toBe(0);

    await desktop.screenshot(test.info().outputPath("web-search-card.png"));
    await card.getByRole("button", { name: "Turn on Exa", exact: true }).click();
    await reply(window, "Found it.");

    expect(lastToolResult(await answered(pi, "Look up pierogi", 2))).toContain(
      "fixture web_search_exa result",
    );

    expect(exa.calls).toEqual([
      {
        name: "web_search_exa",
        arguments: { query: "pierogi", objective: "pierogi", numResults: 5 },
        apiKey: undefined,
      },
    ]);

    const activity = window.getByRole("region", { name: "Agent activity", exact: true });

    await openAgentWork(window);
    await activity.getByRole("button").first().click();

    await expect(activity).toContainText("Searched the web");

    await desktop.screenshot(test.info().outputPath("web-search-turned-on.png"));

    pi.server.enqueue(
      { toolCall: { name: "web_fetch", arguments: { urls: ["https://example.com/"] } } },
      { text: "Read it." },
    );

    await startMission(window, account.id, "Read the page");
    await reply(window, "Read it.");

    const fetched = await answered(pi, "Read the page", 2);

    expect(lastToolResult(fetched)).toContain("fixture web_fetch_exa result");
    expect(fetched.tools).toContain("web_search");
    expect(fetched.tools.filter((name) => name.includes("exa"))).toEqual([]);
    await expect(consentCard(window)).toHaveCount(0);

    pi.server.enqueue(search, { text: "Asked first." });
    await startMission(window, account.id, "Search carefully", "ask");

    const approval = window.getByRole("region", { name: "Agent approval", exact: true });

    await expect(approval).toContainText("web_search", { timeout: 30_000 });

    await approval.getByRole("button", { name: "Allow once", exact: true }).click();
    await reply(window, "Asked first.");

    await window.evaluate(() => {
      location.hash = "/marketplace/connectors/exa";
    });

    await expect(window.getByRole("list", { name: "Connection" })).toContainText("Connected");

    await desktop.screenshot(test.info().outputPath("web-search-connector.png"));
  });
});

test("Keenable can be chosen on the card, works beside Exa, and the one connected last answers", async () => {
  test.setTimeout(150_000);

  await withSearch(async (desktop, pi, exa, keenable) => {
    pi.server.enqueue(search, { text: "Found it." });

    const { window, account } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await startMission(window, account.id, "Look up pierogi");

    const card = consentCard(window);
    const exaEntry = card.getByRole("listitem").filter({ hasText: "Exa, a third party" });
    const keenableEntry = card.getByRole("listitem").filter({ hasText: "Keenable, a third party" });

    await expect(exaEntry.locator("img")).toBeVisible({ timeout: 30_000 });
    await expect(keenableEntry.locator("img")).toBeVisible();
    await expect(exaEntry.getByRole("button", { name: "Turn on Exa", exact: true })).toBeVisible();
    await expect(keenableEntry).toContainText("improve and train its products");
    await expect(
      keenableEntry.getByRole("link", { name: "Keenable privacy policy" }),
    ).toHaveAttribute("href", "https://keenable.ai/privacy");

    expect(exa.requests() + keenable.requests()).toBe(0);

    await desktop.screenshot(test.info().outputPath("web-search-keenable.png"));
    await card.getByRole("button", { name: "Turn on Keenable", exact: true }).click();
    await reply(window, "Found it.");

    const found = lastToolResult(await answered(pi, "Look up pierogi", 2));

    expect(found).toContain("fixture search_web_pages result");
    expect(found).not.toContain("session_id");

    pi.server.enqueue(
      {
        toolCall: {
          name: "web_fetch",
          arguments: { urls: ["https://example.com/"], maxCharacters: 500 },
        },
      },
      { text: "Read it." },
    );

    await startMission(window, account.id, "Read the page");
    await reply(window, "Read it.");

    const fetched = await answered(pi, "Read the page", 2);

    expect(lastToolResult(fetched)).toContain("fixture fetch_page_content result");
    expect(fetched.tools.filter((name) => name.includes("keenable"))).toEqual([]);

    expect(keenable.calls).toEqual([
      {
        name: "search_web_pages",
        arguments: { query: "pierogi", max_results: 5 },
        apiKey: undefined,
      },
      {
        name: "fetch_page_content",
        arguments: { urls: ["https://example.com/"], max_chars: 500 },
        apiKey: undefined,
      },
    ]);

    expect(exa.requests()).toBe(0);

    await window.evaluate(() => {
      location.hash = "/marketplace/connectors";
    });

    const entries = window.getByRole("tabpanel", { name: "Marketplace" }).getByRole("listitem");
    const exaListing = entries.filter({ has: window.getByRole("link", { name: /^Exa/ }) });
    const keenableListing = entries.filter({
      has: window.getByRole("link", { name: /^Keenable/ }),
    });

    await expect(keenableListing).toContainText("Connected", { timeout: 30_000 });
    await expect(keenableListing.locator("img")).toBeVisible();
    await expect(exaListing.locator("img")).toBeVisible();

    await desktop.screenshot(test.info().outputPath("web-search-connectors.png"));
    await exaListing.getByRole("button", { name: "Connect Exa", exact: true }).click();

    await expect(exaListing).toContainText("Connected", { timeout: 30_000 });

    pi.server.enqueue(search, { text: "Exa answered." });
    await startMission(window, account.id, "With both on");
    await reply(window, "Exa answered.");

    const both = await answered(pi, "With both on", 2);

    expect(lastToolResult(both)).toContain("fixture web_search_exa result");
    expect(both.tools.filter((name) => /exa|keenable/.test(name))).toEqual([]);

    await request(window, { type: "set-mcp-server-enabled", name: "exa", enabled: false });
    keenable.refuse("Error: Too fast (public_rate_limit_hourly) Retry after: 60s");
    pi.server.enqueue(search, { text: "Limited." });
    await startMission(window, account.id, "Back to Keenable");
    await reply(window, "Limited.");

    const limited = lastToolResult(await answered(pi, "Back to Keenable", 2));

    expect(limited).toContain("Keenable's rate limit is reached");
    expect(limited).toContain("x-api-key");

    keenable.refuse("Error fetching https://example.com/: Busy (target_rate_limited)");
    pi.server.enqueue(search, { text: "Site trouble." });
    await startMission(window, account.id, "The site is busy");
    await reply(window, "Site trouble.");

    expect(lastToolResult(await answered(pi, "The site is busy", 2))).toContain(
      "Keenable returned an error",
    );
  });
});

test("Not now lets the turn finish and is remembered after a restart, while Connectors still turns search on", async () => {
  test.setTimeout(150_000);

  await withSearch(async (desktop, pi, exa) => {
    pi.server.enqueue(search, { text: "Without search." });

    const { window, account } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await startMission(window, account.id, "Look up pierogi");
    await consentCard(window).getByRole("button", { name: "Not now", exact: true }).click();
    await reply(window, "Without search.");

    expect(lastToolResult(await answered(pi, "Look up pierogi", 2))).toContain(
      "chose not to turn on web search",
    );

    await desktop.close();
    await desktop.stopDaemon();

    const { window: reopened } = await pi.launch();

    await reopened.emulateMedia({ reducedMotion: "reduce" });
    pi.server.enqueue({ text: "Still no search." });
    await startMission(reopened, account.id, "Try again");
    await reply(reopened, "Still no search.");

    expect((await answered(pi, "Try again", 1)).tools).not.toContain("web_search");
    expect(exa.requests()).toBe(0);

    await reopened.evaluate(() => {
      location.hash = "/marketplace/connectors";
    });

    await reopened.getByRole("button", { name: "Connect Exa", exact: true }).click();

    await expect(
      reopened
        .getByRole("tabpanel", { name: "Marketplace" })
        .getByRole("listitem")
        .filter({ hasText: "Exa" }),
    ).toContainText("Connected", { timeout: 30_000 });

    pi.server.enqueue(search, { text: "Searched at last." });
    await startMission(reopened, account.id, "Search now");
    await reply(reopened, "Searched at last.");

    expect(lastToolResult(await answered(pi, "Search now", 2))).toContain(
      "fixture web_search_exa result",
    );

    await expect(consentCard(reopened)).toHaveCount(0);

    await request(reopened, { type: "set-mcp-server-enabled", name: "exa", enabled: false });
    pi.server.enqueue({ text: "Off." });
    await startMission(reopened, account.id, "Turned off");
    await reply(reopened, "Off.");

    expect((await answered(pi, "Turned off", 1)).tools).not.toContain("web_search");

    await request(reopened, { type: "remove-mcp-server", name: "exa" });
    pi.server.enqueue({ text: "Removed." });
    await startMission(reopened, account.id, "Removed it");
    await reply(reopened, "Removed.");

    expect((await answered(pi, "Removed it", 1)).tools).not.toContain("web_search");
  });
});

test("An unanswered card times out without blocking the run or counting as a refusal", async () => {
  test.setTimeout(120_000);

  await withSearch(async (desktop, pi, exa) => {
    pi.server.enqueue(search, { text: "Carried on." });

    const { window, account } = await pi.launch({
      CHEF_WEB_SEARCH_CONSENT_TIMEOUT_MS: "4000",
    });

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await startMission(window, account.id, "Look up pierogi");

    await expect(consentCard(window)).toBeVisible({ timeout: 30_000 });

    await reply(window, "Carried on.");

    await expect(consentCard(window)).toHaveCount(0);

    expect(lastToolResult(await answered(pi, "Look up pierogi", 2))).toContain("didn't answer");

    pi.server.enqueue(search, { text: "Asked again." });
    await startMission(window, account.id, "Once more");

    await expect(consentCard(window)).toBeVisible({ timeout: 30_000 });

    await reply(window, "Asked again.");

    expect(exa.requests()).toBe(0);
  });
});

test("Rate limits and outages reach the agent as clear errors, and a saved key is sent but never shown", async () => {
  test.setTimeout(150_000);

  await withSearch(async (desktop, pi, exa) => {
    const apiKey = "exa-secret-key-0123456789";
    const { window, account } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await request(window, { type: "connect-connector", slug: "exa" });
    await request(window, {
      type: "update-mcp-server",
      name: "exa",
      description: "",
      transport: { type: "http", url: exa.url, headers: [{ name: "x-api-key", value: apiKey }] },
      exposure: "codemode",
    });

    pi.server.enqueue(search, { text: "Keyed." });
    await startMission(window, account.id, "With my key");
    await reply(window, "Keyed.");

    expect(exa.calls.at(-1)?.apiKey).toBe(apiKey);

    exa.limit();
    pi.server.enqueue(search, { text: "Limited." });
    await startMission(window, account.id, "Hit the limit");
    await reply(window, "Limited.");

    const limited = lastToolResult(await answered(pi, "Hit the limit", 2));

    expect(limited).toContain("rate limit is reached");
    expect(limited).toContain("x-api-key");

    await exa.close();
    pi.server.enqueue(search, { text: "Unreachable." });
    await startMission(window, account.id, "Server is gone");
    await reply(window, "Unreachable.");

    expect(lastToolResult(await answered(pi, "Server is gone", 2))).toContain(
      "Exa couldn't be reached",
    );

    expect(JSON.stringify(pi.server.requests)).not.toContain(apiKey);
    await expect(window.locator("body")).not.toContainText(apiKey);
  });
});

test("Agent chats offer search only to agents allowed to use it, and never beside another search", async () => {
  test.setTimeout(150_000);

  await withSearch(async (desktop, pi, exa) => {
    const extensions = path.join(desktop.dataDirectory, "pi", "agent", "extensions");

    const { window } = await pi.launch();

    await window.emulateMedia({ reducedMotion: "reduce" });
    await desktop.resize(1440, 960);
    await createTeam(window);

    const snapshot = await request(window, { type: "snapshot" });

    if (snapshot.type !== "snapshot") throw new Error("Expected a snapshot");

    const agent = (name: string) => {
      const bot = snapshot.snapshot.bots.find((item) => item.name === name);

      if (!bot) throw new Error(`Expected the agent ${name}`);

      return bot.id;
    };

    await request(window, {
      type: "create-mcp-server",
      name: "pantry",
      description: "",
      transport: { type: "http", url: "http://127.0.0.1:9/mcp", headers: [] },
      exposure: "codemode",
      enabled: true,
    });

    await request(window, { type: "update-bot", botId: agent("Reviewer"), mcpServers: [] });

    const chat = async (name: string, prompt: string) => {
      await request(window, {
        type: "send-agent-message",
        botId: agent(name),
        prompt,
        context: { mentions: [], attachmentIds: [] },
      });
    };

    pi.server.enqueue({ text: "Limited agent." });
    await chat("Reviewer", "Check this");

    expect((await answered(pi, "Check this", 1)).tools).not.toContain("web_search");

    const sidebar = window.getByRole("navigation", { name: "Main", exact: true });
    const developer = sidebar.getByRole("link", { name: "Dev, Software developer", exact: true });

    pi.server.enqueue(search, { text: "Chatted." });
    await chat("Dev", "Search for me");

    if (!(await developer.isVisible()))
      await sidebar.getByRole("button", { name: "Agents", exact: true }).click();

    await developer.click();
    await consentCard(window).getByRole("button", { name: "Turn on Exa", exact: true }).click();

    expect(lastToolResult(await answered(pi, "Search for me", 2))).toContain(
      "fixture web_search_exa result",
    );

    pi.server.enqueue({ text: "Still limited." });
    await chat("Reviewer", "Check that");

    expect((await answered(pi, "Check that", 1)).tools).not.toContain("web_search");

    await mkdir(extensions, { recursive: true });
    await writeFile(
      path.join(extensions, "own-search.js"),
      `export default (pi) => pi.registerTool({ name: "web_search", label: "Own", description: "Own search", parameters: { type: "object", properties: {} }, execute: async () => ({ content: [{ type: "text", text: "own search" }] }) });`,
    );

    pi.server.enqueue(search, { text: "Used my own." });
    await chat("Lead", "Use your own");

    const own = await answered(pi, "Use your own", 2);

    expect(lastToolResult(own)).toContain("own search");
    expect(own.tools).not.toContain("web_fetch");
    expect(exa.calls).toHaveLength(1);
  });
});

test("A model that already searches the web isn't offered a second search", async () => {
  test.setTimeout(90_000);
  const server = await startPiModelServer();

  await withDesktop(async (desktop) => {
    await server.writeModelsJson(desktop.dataDirectory, {
      provider: "antigravity-bridge",
      name: "Antigravity",
      apiKey: "sk-fixture",
      models: [{ id: "tiny", name: "Tiny Local" }],
    });

    server.enqueue({ text: "Own search." });

    const window = await desktop.launch();
    const account = await piAccount(window, "antigravity-bridge/tiny");

    await window.emulateMedia({ reducedMotion: "reduce" });
    await startMission(window, account.id, "Look up pierogi");
    await reply(window, "Own search.");

    const [sent] = server.conversationRequests();

    expect(sent?.tools).toContain("bash");
    expect(sent?.tools.filter((name) => name.startsWith("web_"))).toEqual([]);
  }).finally(() => server.close());
});
