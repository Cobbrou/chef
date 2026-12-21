import { IconArrowUpRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowUpRight";
import { IconCheckCircle2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCheckCircle2";
import { IconCircleX } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleX";
import { IconClock } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconClock";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { IconMerged } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMerged";
import { IconPullRequestClosedSimple } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequestClosedSimple";
import {
  botAvatar,
  type Bot,
  type Mission,
  type WorkspaceChanges,
  type WorkspacePullRequest,
} from "@chef/domain";
import { DotMatrixStatus, type DotMatrixStatusState } from "@chef/ui/components/dot-matrix-status";
import { useEffect, useState } from "react";

import { desktop, useDesktopState } from "../shared/api";
import { forgeCopy } from "../shared/lib/forge-copy";
import { formatCompactRelativeTime, useMinuteClock } from "../shared/lib/relative-time";
import { AgentAvatarBadge } from "../shared/ui/agent-avatar";
import { missionTodos, type TodoKind, type Workspace } from "./mission-todos";
import { pullRequestLook } from "./pull-request-state";

const icons: Record<TodoKind, { Icon: typeof IconCheckCircle2; color: string }> = {
  failed: { Icon: IconCircleX, color: "text-diff-removed-foreground" },
  attention: { Icon: IconExclamationTriangle, color: "text-diff-modified-foreground" },
  waiting: { Icon: IconClock, color: "text-muted-foreground" },
  ready: { Icon: IconCheckCircle2, color: "text-diff-added-foreground" },
  merged: { Icon: IconMerged, color: "text-sidebar-primary" },
  closed: { Icon: IconPullRequestClosedSimple, color: "text-diff-removed-foreground" },
};

function useWorkspaceChanges(mission: Mission) {
  const [changes, setChanges] = useState<Partial<Record<string, WorkspaceChanges>>>({});

  useEffect(() => {
    let current = true;

    for (const { repositoryId } of mission.workspaces)
      void desktop.workspaceChanges(mission.id, repositoryId).then(
        (read) => {
          if (current) setChanges((previous) => ({ ...previous, [repositoryId]: read }));
        },
        () => undefined,
      );

    return () => {
      current = false;
    };
  }, [mission.id, mission.workspaces]);

  return changes;
}

function WorkspaceRow({ repository, workspace, pullRequest }: Workspace) {
  const request = pullRequest?.result.status === "found" ? pullRequest.result.pullRequest : null;
  const details = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium">{repository}</span>
        {request && <PullRequestState pullRequest={pullRequest} request={request} />}
      </span>
      <span className="truncate text-muted-foreground">
        {workspace.branch ?? "Current checkout"}
      </span>
    </span>
  );

  if (!request) return <div className="flex px-1.5 py-1">{details}</div>;

  return (
    <a
      href={request.url}
      target="_blank"
      rel="noreferrer"
      className="flex items-start gap-2 rounded-md px-1.5 py-1 outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      {details}
      <IconArrowUpRight
        aria-hidden="true"
        className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
      />
    </a>
  );
}

function PullRequestState({
  pullRequest,
  request,
}: {
  pullRequest: WorkspacePullRequest | undefined;
  request: Parameters<typeof pullRequestLook>[0] & { number: number };
}) {
  const { label, color, Icon } = pullRequestLook(request);
  const sigil = forgeCopy(pullRequest?.provider ?? null).sigil;

  return (
    <span className={`flex shrink-0 items-center gap-1 ${color}`}>
      <Icon aria-hidden="true" className="size-3.5" />
      {sigil}
      {request.number} {label.toLowerCase()}
    </span>
  );
}

export function MissionHoverCard({
  mission,
  state,
  status,
  owner,
  projectLabel,
  pullRequests,
}: {
  mission: Mission;
  state: DotMatrixStatusState;
  status: string;
  owner: Pick<Bot, "id" | "name" | "avatar"> | undefined;
  projectLabel: string | undefined;
  pullRequests: ReadonlyArray<WorkspacePullRequest>;
}) {
  const changes = useWorkspaceChanges(mission);
  const now = useMinuteClock();
  const { view } = useDesktopState();
  const repositories =
    view.status === "ready"
      ? (view.snapshot.projects.find((project) => project.id === mission.projectId)?.repositories ??
        [])
      : [];

  const workspaces = mission.workspaces.map((workspace) => ({
    repository:
      repositories.find((repository) => repository.id === workspace.repositoryId)?.name ??
      "Repository",
    workspace,
    pullRequest: pullRequests.find((entry) => entry.repositoryId === workspace.repositoryId),
    changes: changes[workspace.repositoryId],
  }));

  const todos = missionTodos(workspaces);
  const elapsed = formatCompactRelativeTime(mission.lastActivityAt, now);
  const urgent = state === "attention" || state === "unread";

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <DotMatrixStatus state={state} />
        <span
          className={
            urgent ? "min-w-0 truncate font-medium text-sidebar-primary" : "min-w-0 truncate"
          }
        >
          {status}
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          {elapsed === "now" ? "now" : `${elapsed} ago`}
        </span>
      </p>
      <div className="flex flex-col">
        <p className="line-clamp-2 font-medium">{mission.name}</p>
        {projectLabel && <p className="text-xs text-muted-foreground">{projectLabel}</p>}
      </div>
      {workspaces.length > 0 && (
        <ul aria-label="Repositories" className="-mx-1.5 flex flex-col text-xs">
          {workspaces.map((workspace) => (
            <li key={workspace.workspace.repositoryId}>
              <WorkspaceRow {...workspace} />
            </li>
          ))}
        </ul>
      )}
      {todos.length > 0 && (
        <ul aria-label="To do" className="flex flex-col gap-1 text-xs">
          {todos.map(({ kind, label, detail }) => {
            const { Icon, color } = icons[kind];

            return (
              <li key={`${label}:${detail}`} className="flex items-center gap-2">
                <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${color}`} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {detail && <span className="shrink-0 text-muted-foreground">{detail}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {owner && (
        <p className="flex items-center gap-1.5 text-xs">
          <AgentAvatarBadge avatar={botAvatar(owner)} className="size-4" />
          {owner.name}
        </p>
      )}
    </div>
  );
}
