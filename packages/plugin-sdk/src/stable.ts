import { isMissionUnread, type MissionActivity, missionActivityStatuses } from "@chef/domain";
import type { Snapshot } from "@chef/protocol";

import type { Agent, Mission, MissionStatus, Project } from "./data";

export interface PluginData {
  readonly missions: ReadonlyArray<Mission>;
  readonly projects: ReadonlyArray<Project>;
  readonly agents: ReadonlyArray<Agent>;
}

type MissionSources = Pick<Snapshot, "activity" | "threads">;

const statuses: Record<MissionActivity["status"], MissionStatus> = {
  preparing: "working",
  running: "working",
  "awaiting-approval": "waiting",
};

function missionReader(serverId: string, { activity, threads }: MissionSources) {
  const active = missionActivityStatuses(activity);
  const threadsOf = Map.groupBy(threads, ({ missionId }) => missionId);

  return (mission: Snapshot["missions"][number]): Mission => {
    const status = active.get(mission.id);

    return {
      id: mission.id,
      serverId,
      name: mission.name,
      projectId: mission.projectId,
      agentId: mission.ownerBotId,
      status: status === undefined ? "idle" : statuses[status],
      unread: isMissionUnread(mission, threadsOf.get(mission.id) ?? []),
      archived: mission.archivedAt !== null,
      lastActivityAt: mission.lastActivityAt,
      workspaces: mission.workspaces.map(({ repositoryId, branch, workspacePath }) => ({
        repositoryId,
        branch,
        path: workspacePath,
      })),
    };
  };
}

export const pluginMission = (
  serverId: string,
  mission: Snapshot["missions"][number],
  sources: MissionSources,
): Mission => missionReader(serverId, sources)(mission);

export const pluginData = (
  serverId: string,
  snapshot: MissionSources & Pick<Snapshot, "missions" | "projects" | "bots">,
): PluginData => ({
  missions: snapshot.missions.map(missionReader(serverId, snapshot)),
  projects: snapshot.projects.map((project) => ({
    id: project.id,
    serverId,
    name: project.name,
    archived: project.archivedAt !== null,
    repositories: project.repositories.map(({ id, name, repositoryPath }) => ({
      id,
      name,
      path: repositoryPath,
    })),
  })),
  agents: snapshot.bots.map((bot) => ({
    id: bot.id,
    serverId,
    name: bot.name,
    title: bot.title,
    description: bot.description,
    archived: bot.archivedAt !== null,
  })),
});
