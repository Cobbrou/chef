import path from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { openInstalled } from "./desktop-fixture";
import { withPiDesktop } from "./pi-fixture";
import { install, writePlugin } from "./plugin-fixture";
import { remoteProject, type Server, standaloneServer, startRemoteMission } from "./server-fixture";

const board = `
import { definePlugin } from "@chef/plugin-sdk/app";
import { Button } from "@chef/ui/components/button";
import { createElement as h, useState } from "react";

export default definePlugin((chef) => {
  chef.styles(\`
    .board { display: grid; gap: 16px; align-content: start; padding: 24px; }
    .board h1 { font-size: 20px; font-weight: 600; }
    .board h2 { color: var(--muted-foreground); }
    .board ul { display: grid; gap: 8px; }
    .board li { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 12px; }
    .board li span { flex: 1; }
  \`);

  function Board() {
    const missions = chef.useMissions();
    const projects = chef.useProjects();
    const agents = chef.useAgents();
    const servers = chef.useServers().map((server) => server.id === "local" ? { ...server, name: "This computer" } : server);
    const [said, setSaid] = useState("");
    const act = (work) => () => work().then((result) => setSaid(result ?? "Done"), (cause) => setSaid(cause.message));
    const row = (mission) => {
      const project = projects.find(({ id }) => id === mission.projectId)?.name ?? "no project";
      const state = mission.archived ? "archived" : mission.status;

      return h("li", { key: mission.id },
        h("span", null, mission.name + " · " + project + " · " + state),
        h(Button, { variant: "outline", size: "sm", onClick: () => chef.open({ type: "mission", missionId: mission.id }) }, "Open"),
        h(Button, { variant: "outline", size: "sm", onClick: act(() => chef.sendMessage(mission.id, "Season it")) }, "Send"),
        h(Button, { variant: "outline", size: "sm", onClick: act(() => mission.archived ? chef.unarchiveMission(mission.id) : chef.archiveMission(mission.id)) }, mission.archived ? "Unarchive" : "Archive"));
    };

    return h("div", { className: "board" },
      h("h1", null, "Mission board"),
      h("p", { role: "note" }, said),
      servers.map((server) => h("section", { key: server.id, "aria-label": server.name },
        h("h2", null, server.name + " · " + (server.connected ? "connected" : "disconnected") + " · " + agents.filter(({ serverId }) => serverId === server.id).length + " agents"),
        h(Button, { size: "sm", onClick: act(async () => "Started on " + ((await chef.startMission({ prompt: "Cook the rice", serverId: server.id, projectId: projects.find(({ serverId }) => serverId === server.id)?.id })).serverId === server.id ? server.name : "another server")) }, "Start"),
        h("ul", null, missions.filter(({ serverId }) => serverId === server.id).map(row)))));
  }

  chef.page({ id: "board", title: "Board", sidebar: true, component: Board });
});
`;

const rules = `
import { definePlugin } from "@chef/plugin-sdk/daemon";

export default definePlugin((chef) => {
  chef.operation("mission.archive", async (next, input) => {
    const mission = (await chef.missions()).find(({ id }) => id === input.missionId);
    if (mission.name === "Kitchen soup") throw new Error("The soup isn't served yet");
    await next(input);
  });
});
`;

const showBoard = (window: Page) =>
  window.evaluate(() => {
    location.hash = "/plugins/board/board";
  });

async function pair(window: Page, server: Server, name: string): Promise<void> {
  const pairing = await server.pair();

  await window.evaluate((input) => globalThis.window.chef.addServer(input), {
    address: pairing.url,
    code: pairing.code,
    name,
  });
}

test("a plug-in lists missions of every server live, and starts, opens, messages and archives them where they live", async () => {
  test.setTimeout(240_000);
  await withPiDesktop(async (desktop, pi) => {
    const directory = path.join(desktop.directory, "kitchen");
    const kitchen = await standaloneServer(directory, pi.server);

    const use = async () => {
      await kitchen.start();
      const project = await remoteProject(kitchen, directory, "Menu");
      const soup = await startRemoteMission(kitchen, "Kitchen soup", "Make a soup.", project);

      await startRemoteMission(kitchen, "Kitchen stew", "Make a stew.");
      await kitchen.request({
        type: "install-pi-package",
        source: await writePlugin(directory, { id: "rules", name: "House rules", daemon: rules }),
      });

      const { window } = await pi.launch();

      await window.emulateMedia({ reducedMotion: "reduce" });
      await desktop.resize(1440, 900);
      await openInstalled(window, "Plug-ins");
      await install(
        window,
        await writePlugin(desktop.directory, { id: "board", name: "Board", app: board }),
        "Board",
      );

      await showBoard(window);
      const page = window.locator(".board");
      const said = page.getByRole("note");
      const here = page.getByRole("region").first();
      const there = page.getByRole("region", { name: "Kitchen", exact: true });

      await expect(here).toContainText("connected");
      await expect(there).toHaveCount(0);

      await pair(window, kitchen, "Kitchen");

      await expect(there).toContainText("Kitchen · connected");

      const soupRow = there.getByRole("listitem").filter({ hasText: "Kitchen soup" });
      const stewRow = there.getByRole("listitem").filter({ hasText: "Kitchen stew" });

      await expect(soupRow).toContainText("Kitchen soup · Menu · idle");
      await expect(stewRow).toContainText("Kitchen stew · no project · idle");
      await expect(here.getByRole("listitem")).toHaveCount(0);

      await here.getByRole("button", { name: "Start", exact: true }).click();

      await expect(here.getByRole("listitem")).toHaveCount(1);
      await expect(here.getByRole("listitem")).toContainText("· no project · idle");
      await expect(there.getByRole("listitem")).toHaveCount(2);

      await there.getByRole("button", { name: "Start", exact: true }).click();

      await expect(said).toHaveText("Started on Kitchen");
      await expect(there.getByRole("listitem")).toHaveCount(3);

      await stewRow.getByRole("button", { name: "Archive", exact: true }).click();

      await expect(stewRow).toContainText("archived");

      await soupRow.getByRole("button", { name: "Archive", exact: true }).click();

      await expect(said).toContainText("House rules stopped this: The soup isn't served yet");
      await expect(soupRow).toContainText("idle");

      for (const colorScheme of ["light", "dark"] as const) {
        await window.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await desktop.screenshot(test.info().outputPath(`board-${colorScheme}.png`));
      }

      await stewRow.getByRole("button", { name: "Unarchive", exact: true }).click();

      await expect(stewRow).toContainText("idle");

      await soupRow.getByRole("button", { name: "Send", exact: true }).click();

      await expect(said).toHaveText("Done");

      await soupRow.getByRole("button", { name: "Open", exact: true }).click();

      await expect(window).toHaveURL(new RegExp(`#/missions/.+~${soup}$`));
      await expect(
        window.getByRole("log", { name: "Messages", exact: true }).getByText("Season it"),
      ).toBeVisible();

      await kitchen.stop();
      await showBoard(window);

      await expect(there).toContainText("Kitchen · disconnected");
    };

    await use().finally(() => kitchen.stop());
  });
});
