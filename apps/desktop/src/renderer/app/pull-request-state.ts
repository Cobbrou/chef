import { IconMergeConflictSimple } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMergeConflictSimple";
import { IconMerged } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMerged";
import { IconPullRequest } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequest";
import { IconPullRequestClosedSimple } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequestClosedSimple";
import type { PullRequest } from "@chef/domain";

export type PullRequestLook = { label: string; color: string; Icon: typeof IconPullRequest };

export const pullRequestStates: Record<PullRequest["state"], PullRequestLook> = {
  open: { label: "Open", color: "text-diff-added-foreground", Icon: IconPullRequest },
  draft: { label: "Draft", color: "text-muted-foreground", Icon: IconPullRequest },
  merged: { label: "Merged", color: "text-sidebar-primary", Icon: IconMerged },
  closed: {
    label: "Closed",
    color: "text-diff-removed-foreground",
    Icon: IconPullRequestClosedSimple,
  },
};

const conflicting: PullRequestLook = {
  label: "Conflicts",
  color: "text-diff-modified-foreground",
  Icon: IconMergeConflictSimple,
};

export function pullRequestLook(pullRequest: Pick<PullRequest, "state" | "mergeable">) {
  const unfinished = pullRequest.state === "open" || pullRequest.state === "draft";

  return unfinished && pullRequest.mergeable === "conflicting"
    ? conflicting
    : pullRequestStates[pullRequest.state];
}
