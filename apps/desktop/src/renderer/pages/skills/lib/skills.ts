import {
  type InstalledSkill,
  type SkillCatalog,
  SkillName,
  type SkillsShSkill,
} from "@chef/domain";
import type { SkillCommand } from "@chef/protocol";
import { Schema } from "effect";

export const isSkillName = Schema.is(SkillName);

export type ChangeSkills = (
  command: Exclude<SkillCommand, { type: "skill-catalog" | "read-skill" | "search-skills-sh" }>,
) => Promise<SkillCatalog>;

export function matches(skill: InstalledSkill, query: string) {
  const needle = query.toLocaleLowerCase();

  return (
    skill.name.toLocaleLowerCase().includes(needle) ||
    skill.description.toLocaleLowerCase().includes(needle)
  );
}

const folderOf = (directory: string) => directory.split(/[\\/]/).at(-1) ?? "";

// SAFETY: the skills CLI records owner/repo as a skill's origin and names its folder after the skill id, so the pair identifies an install from a search result.
export function installedFrom(
  skills: ReadonlyArray<InstalledSkill>,
  result: Pick<SkillsShSkill, "source" | "skillId" | "name">,
): InstalledSkill | undefined {
  const source = result.source.toLowerCase();

  return skills.find(
    (skill) =>
      skill.source.type === "skills.sh" &&
      skill.source.origin.toLowerCase().replace(/\.git$/, "") === source &&
      [skill.name, folderOf(skill.directory)].some(
        (name) => name === result.skillId || name === result.name,
      ),
  );
}
