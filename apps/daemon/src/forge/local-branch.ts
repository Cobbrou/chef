import type {
  ForgeComparison,
  ForgeRepositoryTarget,
  Mission,
  MissionWorkspace,
} from "@chef/domain";
import { Effect } from "effect";

import { RepositoryError } from "../projects/repositories";
import { attempt, runPromise } from "../shared/errors";
import { git, gitText, maxStatusBytes } from "../workspaces/git";

export type LocalBranch = {
  readonly missionId: string;
  readonly workspace: MissionWorkspace;
  readonly branch: string;
};

const commitLimit = 100;

export function missionBranch(
  missions: ReadonlyArray<Mission>,
  repositoryId: string,
  branch: string,
): LocalBranch | null {
  for (const mission of missions) {
    if (mission.archivedAt !== null) continue;
    const workspace = mission.workspaces.find(
      (item) => item.repositoryId === repositoryId && item.branch === branch,
    );

    if (workspace) return { missionId: mission.id, workspace, branch };
  }

  return null;
}

const resolves = (path: string, ref: string, signal: AbortSignal) =>
  gitText(path, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], signal);

export function refreshRemoteBranch(
  path: string,
  branch: string,
  signal: AbortSignal,
): Promise<void> {
  return runPromise(
    attempt(() =>
      git(
        path,
        [
          "fetch",
          "--quiet",
          "--no-tags",
          "origin",
          `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
        ],
        signal,
        maxStatusBytes,
        30_000,
      ),
    ).pipe(Effect.ignore),
  );
}

export async function baseRef(path: string, base: string, signal: AbortSignal): Promise<string> {
  await refreshRemoteBranch(path, base, signal);

  for (const ref of [`refs/remotes/origin/${base}`, `refs/heads/${base}`])
    if (await resolves(path, ref, signal)) return ref;

  throw new RepositoryError(`${base} isn't in this repository. Choose another branch.`, "branch");
}

export async function compareLocally(
  { missionId, workspace, branch }: LocalBranch,
  base: string,
  signal: AbortSignal,
): Promise<ForgeComparison> {
  const path = workspace.workspacePath;
  const target = await baseRef(path, base, signal);
  const head = `refs/heads/${branch}`;
  const log = await git(
    path,
    ["log", "--reverse", "-z", "--format=%H%x1f%s%x1f%an%x1f%aI", `${target}..${head}`],
    signal,
    maxStatusBytes,
    15_000,
  );

  const commits = log
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [sha = "", title = "", author = "", createdAt = ""] = line.trim().split("\x1f");

      return { sha, title, author: author || null, createdAt, url: null };
    });

  const stats = (
    await git(path, ["diff", "--numstat", `${target}...${head}`], signal, maxStatusBytes, 15_000)
  )
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) =>
      line
        .split("\t")
        .slice(0, 2)
        .map((count) => Number(count) || 0),
    );

  const [local, published] = await Promise.all([
    resolves(path, head, signal),
    refreshRemoteBranch(path, branch, signal).then(() =>
      resolves(path, `refs/remotes/origin/${branch}`, signal),
    ),
  ]);

  return {
    commits: commits.slice(-commitLimit),
    commitCount: commits.length,
    files: stats.length,
    additions: stats.reduce((sum, [added = 0]) => sum + added, 0),
    deletions: stats.reduce((sum, [, removed = 0]) => sum + removed, 0),
    missionId,
    unpublished: local !== published,
  };
}

export function publishBranch(
  { workspace, branch }: LocalBranch,
  repository: ForgeRepositoryTarget,
  signal: AbortSignal,
): Promise<void> {
  const ref = `refs/heads/${branch}`;

  return runPromise(
    attempt(() =>
      git(
        workspace.workspacePath,
        ["push", "origin", `${ref}:${ref}`],
        signal,
        maxStatusBytes,
        120_000,
      ),
    ).pipe(
      Effect.asVoid,
      Effect.mapError(
        () =>
          new RepositoryError(
            `Couldn't push ${branch} to ${repository.repository}. Check your Git access to this remote, then try again.`,
            "repository",
          ),
      ),
    ),
  );
}
