import { IconCircleDashed } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleDashed";
import { type Bot, botAvatar, type Mission, noAgentLabel } from "@chef/domain";
import { Link } from "@tanstack/react-router";

import { AgentAvatarBadge } from "../../../shared/ui/agent-avatar";
import { missionStatus, MissionStatusIcon } from "./MissionStatusIcon";

export function StartedMissionRow({
  mission,
  owner,
  working,
}: {
  mission: Pick<Mission, "id" | "name"> | undefined;
  owner: Pick<Bot, "id" | "name" | "avatar"> | undefined;
  working: boolean;
}) {
  if (!mission)
    return (
      <span className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
        <IconCircleDashed aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">A mission that was deleted</span>
      </span>
    );

  const ownerLabel = `${owner?.name ?? noAgentLabel} owns this mission`;
  const status = missionStatus(working);

  return (
    <span className="flex min-w-0 items-center gap-2.5" data-slot="started-mission">
      {owner ? (
        <AgentAvatarBadge avatar={botAvatar(owner)} label={ownerLabel} className="size-4" />
      ) : (
        <IconCircleDashed role="img" aria-label={ownerLabel} className="size-4 shrink-0" />
      )}
      <Link
        to="/missions/$missionId"
        params={{ missionId: mission.id }}
        title={ownerLabel}
        className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
      >
        {mission.name}
      </Link>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        <MissionStatusIcon status={status} />
        {status}
      </span>
    </span>
  );
}
