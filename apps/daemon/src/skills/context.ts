import { homedir } from "node:os";

import type { Database } from "@chef/database";
import type { Mission, Project, Skill } from "@chef/domain";

import type { CatalogDiscovery, SkillLocation } from "./catalog";
import { activeSkills, type DiscoveredSkill, discoverSkills } from "./discovery";

export type SkillDatabase = Pick<Database, "snapshot" | "skillStates">;

export const daemonHome = (): string => homedir();

export async function catalogDiscovery(database: SkillDatabase): Promise<CatalogDiscovery> {
  const [{ projects }, states] = await Promise.all([database.snapshot(), database.skillStates()]);

  return {
    home: daemonHome(),
    states,
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      checkouts: project.repositories.map((repository) => repository.repositoryPath),
    })),
  };
}

export const missionSkillDirectories = (
  project: Pick<Project, "repositories"> | null,
  mission: Pick<Mission, "workspaces"> | null,
): readonly string[] =>
  (project?.repositories ?? []).map(
    (repository) =>
      mission?.workspaces.find((workspace) => workspace.repositoryId === repository.id)
        ?.workspacePath ?? repository.repositoryPath,
  );

export async function availableSkills(
  database: Pick<Database, "skillStates">,
  location: SkillLocation,
  cwds: readonly string[],
): Promise<DiscoveredSkill[]> {
  const [discovered, states] = await Promise.all([
    discoverSkills({ location, home: daemonHome() }, cwds),
    database.skillStates(),
  ]);

  return activeSkills(discovered, states);
}

export const skillSummaries = (skills: readonly DiscoveredSkill[]): Skill[] =>
  skills
    .map(({ name, description }) => ({ name, description }))
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
