import { IconAgent } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconAgent";
import { IconForkCode } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconForkCode";
import { IconLayoutRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconLayoutRight";
import { botAvatar, missionActivityStatuses, type Bot, type Project } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@chef/ui/components/empty";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@chef/ui/components/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useId, useState } from "react";

import { missionStatus, MissionStatusIcon } from "../../../entities/mission";
import { DeleteAgentDialog } from "../../../features/manage-agent";
import { useDesktopState } from "../../../shared/api";
import { usePageTab } from "../../../shared/model";
import { AgentAvatarBadge } from "../../../shared/ui/agent-avatar";
import { ActivityOverview } from "../../../widgets/activity-overview";
import { ActivityLinkContext } from "../../../widgets/chat-transcript";
import { AgentChat } from "./AgentChat";
import { AgentDetails } from "./AgentDetails";

type AgentTab = "chat" | "activity";

function MissingAgent() {
  return (
    <Empty className="m-auto">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconAgent />
        </EmptyMedia>
        <EmptyTitle>
          <h1>Agent not found</h1>
        </EmptyTitle>
        <EmptyDescription>This agent was deleted or never existed.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" render={<Link to="/" />}>
          Go home
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function AgentMissions({ agent }: { agent: Bot }) {
  const { view } = useDesktopState();

  if (view.status !== "ready") return null;
  const working = missionActivityStatuses(view.snapshot.activity);
  const missions = view.snapshot.missions
    .filter((mission) => mission.ownerBotId === agent.id && mission.archivedAt === null)
    .toSorted((left, right) => right.lastActivityAt.localeCompare(left.lastActivityAt));

  return (
    <section
      aria-labelledby="agent-missions"
      className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-6 pt-6"
    >
      <h2 id="agent-missions" className="text-sm font-medium">
        Missions
      </h2>
      {missions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{agent.name} doesn’t own a mission yet.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {missions.map((mission) => {
            const status = missionStatus(working.has(mission.id));

            return (
              <li key={mission.id} className="flex min-w-0 items-center gap-2.5">
                <IconForkCode aria-hidden="true" className="size-4 shrink-0" />
                <Link
                  to="/missions/$missionId"
                  params={{ missionId: mission.id }}
                  className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
                >
                  {mission.name}
                </Link>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <MissionStatusIcon status={status} />
                  {status}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function AgentActivity({ agent, projects }: { agent: Bot; projects: ReadonlyArray<Project> }) {
  return (
    <ScrollArea className="flex min-h-0 flex-1 flex-col">
      <AgentMissions agent={agent} />
      <ActivityOverview projects={projects} agent={agent} />
    </ScrollArea>
  );
}

export function AgentPage({ agentId }: { agentId: string }) {
  const { view } = useDesktopState();
  const navigate = useNavigate();
  const pageTab = usePageTab();
  const detailsId = useId();
  const [tab, setTab] = useState<AgentTab>("chat");
  const [details, setDetails] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const openActivity = useCallback(() => setTab("activity"), []);
  const seededVisit = useLocation({
    select: ({ pathname, state }) =>
      pathname === `/agents/${agentId}` && state.agentPrompt !== undefined
        ? state.__TSR_key
        : undefined,
  });

  useEffect(() => {
    if (seededVisit) setTab("chat");
  }, [seededVisit]);

  if (view.status !== "ready") return null;
  const agent = view.snapshot.bots.find((bot) => bot.id === agentId && bot.archivedAt === null);

  if (!agent) return <MissingAgent />;
  const projects = view.snapshot.projects.filter((project) => project.archivedAt === null);

  return (
    <div className="flex min-h-0 flex-1">
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value === "activity" ? "activity" : "chat")}
        className="min-h-0 min-w-0 flex-1"
      >
        <header className="flex min-h-11 min-w-0 shrink-0 items-center gap-2.5 border-b px-4">
          <AgentAvatarBadge avatar={botAvatar(agent)} className="size-6 shrink-0" />
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h1 className="truncate text-sm font-medium">{agent.name}</h1>
            <p className="truncate text-xs text-muted-foreground">{agent.title}</p>
          </div>
          <TabsList variant="line" aria-label={`${agent.name} views`}>
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Agent details"
                  aria-expanded={details}
                  aria-controls={details ? detailsId : undefined}
                  onClick={() => setDetails((open) => !open)}
                />
              }
            >
              <IconLayoutRight aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>{details ? "Hide details" : "Show details"}</TooltipContent>
          </Tooltip>
        </header>
        <TabsContent value="chat" keepMounted className="flex min-h-0 flex-col">
          <ActivityLinkContext value={openActivity}>
            <AgentChat key={agent.id} agent={agent} hidden={tab !== "chat"} />
          </ActivityLinkContext>
        </TabsContent>
        <TabsContent value="activity" className="flex min-h-0 flex-col">
          <AgentActivity agent={agent} projects={projects} />
        </TabsContent>
      </Tabs>
      {details && (
        <AgentDetails
          id={detailsId}
          agent={agent}
          projects={projects}
          onDelete={() => setDeleting(true)}
        />
      )}
      <DeleteAgentDialog
        agent={agent}
        open={deleting}
        onOpenChange={setDeleting}
        onDeleted={() =>
          void navigate({
            to: "/",
            search: {},
            state: pageTab ? { replacesTab: pageTab } : undefined,
          })
        }
      />
    </div>
  );
}
