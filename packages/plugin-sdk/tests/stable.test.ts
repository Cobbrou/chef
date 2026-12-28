import { expect, test } from "bun:test";

import { Bot, Mission, MissionActivity, Project, Thread } from "@chef/domain";
import { Schema } from "effect";

import type { Mission as PluginMission } from "../src/data";
import { pluginData, pluginMessage } from "../src/stable";

const project = "00000000-0000-4000-8000-000000000001";
const repository = "00000000-0000-4000-8000-000000000002";
const agent = "00000000-0000-4000-8000-000000000003";
const account = "00000000-0000-4000-8000-000000000004";
const waiting = "00000000-0000-4000-8000-000000000005";
const running = "00000000-0000-4000-8000-000000000006";
const archived = "00000000-0000-4000-8000-000000000007";

const mission = {
  id: waiting,
  projectId: project,
  harnessId: "pi",
  agentAccountId: account,
  model: null,
  effort: null,
  approvalMode: "auto",
  name: "Cook the rice",
  mode: "worktree",
  workspaces: [{ repositoryId: repository, branch: "feat/rice", workspacePath: "/work/rice" }],
  lastActivityAt: "2026-10-12T10:00:00.000Z",
  lastReadAt: "2026-10-12T09:00:00.000Z",
  archivedAt: null,
  parentMissionId: null,
  ownerBotId: agent,
  startedFrom: null,
};

const thread = (missionId: string, lastReadAt: string) => ({
  id: missionId,
  missionId,
  botId: null,
  createdAt: "2026-10-12T08:00:00.000Z",
  lastActivityAt: "2026-10-12T10:00:00.000Z",
  lastReadAt,
});

const stored = Schema.decodeUnknownSync(
  Schema.Struct({
    missions: Schema.Array(Mission),
    projects: Schema.Array(Project),
    bots: Schema.Array(Bot),
    threads: Schema.Array(Thread),
    activity: Schema.Array(MissionActivity),
  }),
);

test("what Chef stores becomes the data plug-ins are promised", () => {
  const snapshot = stored({
    missions: [
      mission,
      { ...mission, id: running, projectId: null, ownerBotId: null, workspaces: [] },
      { ...mission, id: archived, archivedAt: "2026-10-12T11:00:00.000Z" },
    ],
    projects: [
      {
        id: project,
        name: "Kitchen",
        image: null,
        archivedAt: null,
        repositories: [
          {
            id: repository,
            name: "rice",
            repositoryPath: "/code/rice",
            remoteUrl: null,
            provider: null,
            owner: null,
            avatarUrl: null,
            baseBranch: null,
          },
        ],
      },
    ],
    bots: [
      {
        id: agent,
        name: "Sous",
        title: "Sous-chef",
        description: "Cooks.",
        instructions: "Cook.",
        image: null,
        avatar: null,
        harnessId: "pi",
        agentAccountId: null,
        model: null,
        effort: null,
        approvalMode: "auto",
        skills: { type: "all" },
        mcpServers: [],
        availability: { type: "everywhere" },
        position: 0,
        createdAt: "2026-10-12T08:00:00.000Z",
        archivedAt: null,
      },
    ],
    threads: [
      thread(waiting, "2026-10-12T09:00:00.000Z"),
      thread(running, "2026-10-12T10:00:00.000Z"),
      thread(archived, "2026-10-12T10:00:00.000Z"),
    ],
    activity: [
      { missionId: waiting, threadId: waiting, status: "awaiting-approval" },
      { missionId: running, threadId: running, status: "preparing" },
    ],
  });

  const rice: PluginMission = {
    id: waiting,
    serverId: "a1b2c3d4",
    name: "Cook the rice",
    projectId: project,
    agentId: agent,
    status: "waiting",
    unread: true,
    archived: false,
    lastActivityAt: "2026-10-12T10:00:00.000Z",
    workspaces: [{ repositoryId: repository, branch: "feat/rice", path: "/work/rice" }],
  };

  expect(pluginData("a1b2c3d4", snapshot)).toEqual({
    missions: [
      rice,
      {
        ...rice,
        id: running,
        projectId: null,
        agentId: null,
        status: "working",
        unread: false,
        workspaces: [],
      },
      { ...rice, id: archived, status: "idle", unread: false, archived: true },
    ],
    projects: [
      {
        id: project,
        serverId: "a1b2c3d4",
        name: "Kitchen",
        archived: false,
        repositories: [{ id: repository, name: "rice", path: "/code/rice" }],
      },
    ],
    agents: [
      {
        id: agent,
        serverId: "a1b2c3d4",
        name: "Sous",
        title: "Sous-chef",
        description: "Cooks.",
        archived: false,
      },
    ],
  });
});

test("a message keeps who wrote it and which server has it", () => {
  const sentBy = (author: Parameters<typeof pluginMessage>[1]["author"]) =>
    pluginMessage("a1b2c3d4", {
      messageId: waiting,
      author,
      text: "Rinse it first",
      createdAt: "2026-10-12T10:00:00.000Z",
    }).sentBy;

  expect(
    pluginMessage("a1b2c3d4", {
      messageId: waiting,
      author: { type: "person", personId: null, name: null },
      text: "Rinse it first",
      createdAt: "2026-10-12T10:00:00.000Z",
    }),
  ).toEqual({
    id: waiting,
    serverId: "a1b2c3d4",
    sentBy: { type: "user" },
    text: "Rinse it first",
    sentAt: "2026-10-12T10:00:00.000Z",
  });

  expect(sentBy({ type: "pi" })).toEqual({ type: "agent", agentId: null });
  expect(sentBy({ type: "chef" })).toEqual({ type: "chef" });
});
