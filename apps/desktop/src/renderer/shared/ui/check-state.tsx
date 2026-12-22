import { IconCircleCheck } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleCheck";
import { IconCircleDotted } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleDotted";
import { IconCircleMinus } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleMinus";
import { IconCircleX } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleX";
import type { PullRequestCheck } from "@chef/domain";

export const checkStateLabels: Record<PullRequestCheck["state"], string> = {
  pending: "Pending",
  success: "Passed",
  failure: "Failed",
  skipped: "Skipped",
};

const checkIcons: Record<PullRequestCheck["state"], typeof IconCircleCheck> = {
  pending: IconCircleDotted,
  success: IconCircleCheck,
  failure: IconCircleX,
  skipped: IconCircleMinus,
};

const checkColors: Record<PullRequestCheck["state"], string> = {
  pending: "text-diff-modified-foreground",
  success: "text-diff-added-foreground",
  failure: "text-destructive",
  skipped: "text-muted-foreground",
};

export function overallCheck(checks: ReadonlyArray<PullRequestCheck>): PullRequestCheck["state"] {
  if (checks.some((check) => check.state === "failure")) return "failure";
  if (checks.some((check) => check.state === "pending")) return "pending";

  return checks.some((check) => check.state === "success") ? "success" : "skipped";
}

export function CheckStateIcon({
  state,
  className = "size-4",
}: {
  state: PullRequestCheck["state"];
  className?: string;
}) {
  const Icon = checkIcons[state];

  return <Icon aria-hidden="true" className={`shrink-0 ${className} ${checkColors[state]}`} />;
}
