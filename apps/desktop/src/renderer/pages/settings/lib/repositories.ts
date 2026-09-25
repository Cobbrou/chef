import type { Project } from "@chef/domain";

export function repositorySummary(project: Project): string {
  const [only] = project.repositories;

  if (project.repositories.length === 0) return "No repositories";
  if (project.repositories.length > 1) return `${project.repositories.length} repositories`;
  return only?.owner ? `${only.owner}/${only.name}` : (only?.name ?? "1 repository");
}
