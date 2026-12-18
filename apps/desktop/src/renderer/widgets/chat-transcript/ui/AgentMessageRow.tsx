import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { IconPaperPlaneTopRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPaperPlaneTopRight";
import { agentMessageStopReason, type AgentReference, type Bot } from "@chef/domain";
import { Marker, MarkerContent, MarkerIcon } from "@chef/ui/components/marker";
import { Link } from "@tanstack/react-router";

import { useDesktopState } from "../../../shared/api";
import { AgentAvatar, botAvatarById } from "../../../shared/ui/agent-avatar";
import type { SentAgentMessage } from "../model/thread-projection";

type Bots = ReadonlyArray<Pick<Bot, "id" | "avatar">>;

export function AgentLink({ agent, bots }: { agent: AgentReference; bots: Bots }) {
  const { botId } = agent;
  const known = botId !== null && bots.some((bot) => bot.id === botId);

  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      {botId !== null && (
        <AgentAvatar
          avatar={botAvatarById(bots, botId)}
          className="size-3.5 shrink-0 self-center"
        />
      )}
      {known ? (
        <Link to="/agents/$agentId" params={{ agentId: botId }}>
          {agent.name}
        </Link>
      ) : (
        agent.name
      )}
    </span>
  );
}

function MissionLink({ missionId }: { missionId: string }) {
  const { view } = useDesktopState();
  const mission =
    view.status === "ready"
      ? view.snapshot.missions.find((item) => item.id === missionId)
      : undefined;

  return mission ? (
    <Link to="/missions/$missionId" params={{ missionId }}>
      {mission.name}
    </Link>
  ) : (
    <span>a mission that was deleted</span>
  );
}

export function AgentMessageRow({ entry, bots }: { entry: SentAgentMessage; bots: Bots }) {
  const target =
    entry.target.type === "agent" ? (
      <AgentLink agent={{ botId: entry.target.botId, name: entry.target.name }} bots={bots} />
    ) : (
      <MissionLink missionId={entry.target.missionId} />
    );

  if (entry.stopped)
    return (
      <Marker role="status" data-slot="agent-message-stopped">
        <MarkerIcon>
          <IconExclamationTriangle />
        </MarkerIcon>
        <MarkerContent>
          Chef stopped {entry.sender.name}{" "}
          {entry.target.type === "agent" ? "messaging" : "posting in"} {target}:{" "}
          {agentMessageStopReason(entry.stopped)}. A message from you starts fresh.
        </MarkerContent>
      </Marker>
    );

  return (
    <Marker data-slot="agent-message-sent">
      <MarkerIcon>
        <IconPaperPlaneTopRight />
      </MarkerIcon>
      <MarkerContent>
        {entry.target.type === "agent" ? "Messaged" : "Posted in"} {target}
        {entry.ask ? " and asked for an answer" : ""}
      </MarkerContent>
    </Marker>
  );
}
