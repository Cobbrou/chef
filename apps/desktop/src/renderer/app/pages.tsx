import { IconAgent } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconAgent";
import { IconChatBubble7 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChatBubble7";
import { IconCompassRound } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCompassRound";
import { IconDevices } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconDevices";
import { IconEditSmall1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEditSmall1";
import { IconNoteText } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconNoteText";
import { IconPieChart1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPieChart1";
import { IconPullRequest } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequest";
import { IconSettingsGear2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsGear2";
import { IconStore1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconStore1";
import { botAvatar } from "@chef/domain";

import { AgentPage } from "../pages/agent";
import { AnalyticsPage } from "../pages/analytics";
import { DraftsPage } from "../pages/drafts";
import { HomePage, NotFoundPage } from "../pages/home";
import {
  MarketplaceAgentDetails,
  MarketplaceAgents,
  MarketplaceConnectorDetails,
  MarketplaceConnectors,
  MarketplacePluginDetails,
  MarketplacePlugins,
  MarketplaceSkillDetails,
  MarketplaceSkills,
} from "../pages/marketplace";
import { MissionPage } from "../pages/mission";
import { PullRequestsPage } from "../pages/pull-requests";
import {
  AgentSettings,
  AgentsSettings,
  AppearanceSettings,
  ArchiveSettings,
  AvailableModelsSettings,
  BehaviorSettings,
  DevicesSettings,
  ForgeSettings,
  GeneralSettings,
  KeybindsSettings,
  ModelsSettings,
  NewAgentSettings,
  NotificationsSettings,
  ProjectSettings,
  ProjectsSettings,
  RephraseSettings,
  ServersSettings,
  SourceControlSettings,
} from "../pages/settings";
import { serverOf, useDesktopState, type DesktopView, type ServerView } from "../shared/api";
import { AgentAvatar } from "../shared/ui/agent-avatar";
import { RemoteMissionPage } from "./RemoteMissionPage";
import type { PageMatch } from "./router";

export function pageKey(match: PageMatch) {
  if (match.routeId === "/")
    return `home:${match.search.projectId === null ? "none" : (match.search.projectId ?? "")}`;

  if (match.routeId === "/missions/$missionId") return `mission:${match.params.missionId}`;

  if (match.routeId.startsWith("/marketplace")) return "marketplace";

  return match.routeId.startsWith("/settings") ? "settings" : `page:${match.pathname}`;
}

export function renderPage(match: PageMatch) {
  switch (match.routeId) {
    case "/":
      return <HomePage initialProjectId={match.search.projectId} />;
    case "/missions/$missionId":
      return match.paramsError ? (
        <MissionPage missionId="" />
      ) : (
        <RemoteMissionPage missionId={match.params.missionId}>
          <MissionPage missionId={match.params.missionId} />
        </RemoteMissionPage>
      );
    case "/agents/$agentId":
      return <AgentPage agentId={match.paramsError ? "" : match.params.agentId} />;
    case "/pull-requests":
      return <PullRequestsPage />;
    case "/drafts":
      return <DraftsPage />;
    case "/analytics":
      return <AnalyticsPage />;
    case "/marketplace/agents":
      return <MarketplaceAgents search={match.search} />;
    case "/marketplace/agents/$slug":
      return <MarketplaceAgentDetails slug={match.paramsError ? "" : match.params.slug} />;
    case "/marketplace/skills":
      return <MarketplaceSkills search={match.search} />;
    case "/marketplace/skills/$name":
      return <MarketplaceSkillDetails name={match.paramsError ? "" : match.params.name} />;
    case "/marketplace/connectors":
      return <MarketplaceConnectors search={match.search} />;
    case "/marketplace/connectors/$slug":
      return <MarketplaceConnectorDetails slug={match.paramsError ? "" : match.params.slug} />;
    case "/marketplace/plugins":
      return <MarketplacePlugins search={match.search} />;
    case "/marketplace/plugins/$slug":
      return <MarketplacePluginDetails slug={match.paramsError ? "" : match.params.slug} />;
    case "/settings/general":
      return <GeneralSettings />;
    case "/settings/appearance":
      return <AppearanceSettings />;
    case "/settings/keybinds":
      return <KeybindsSettings />;
    case "/settings/notifications":
      return <NotificationsSettings />;
    case "/settings/devices":
      return <DevicesSettings />;
    case "/settings/servers":
      return <ServersSettings />;
    case "/settings/agents":
      return <AgentsSettings />;
    case "/settings/agents/new":
      return <NewAgentSettings />;
    case "/settings/agents/$agentId":
      return <AgentSettings agentId={match.paramsError ? "" : match.params.agentId} />;
    case "/settings/behavior":
      return <BehaviorSettings />;
    case "/settings/models":
      return <ModelsSettings />;
    case "/settings/models/available":
      return <AvailableModelsSettings />;
    case "/settings/rephrase":
      return <RephraseSettings />;
    case "/settings/projects":
      return <ProjectsSettings />;
    case "/settings/projects/$projectId":
      return <ProjectSettings projectId={match.paramsError ? "" : match.params.projectId} />;
    case "/settings/source-control":
      return <SourceControlSettings />;
    case "/settings/source-control/$forge":
      return <ForgeSettings forge={match.paramsError ? undefined : match.params.forge} />;
    case "/settings/archive":
      return <ArchiveSettings />;
    default:
      return <NotFoundPage />;
  }
}

export function pageTitle(
  match: PageMatch,
  view: DesktopView,
  servers: ReadonlyArray<ServerView> = [],
) {
  if (match.routeId === "/") return "New mission";
  if (match.routeId === "/missions/$missionId") {
    const missionId = match.params.missionId;
    const snapshot =
      servers.find((server) => server.info.id === serverOf(missionId))?.snapshot ??
      (view.status === "ready" ? view.snapshot : null);

    return snapshot?.missions.find((mission) => mission.id === missionId)?.name || "Mission";
  }

  if (match.routeId === "/agents/$agentId")
    return (
      (view.status === "ready" &&
        view.snapshot.bots.find((bot) => bot.id === match.params.agentId)?.name) ||
      "Agent"
    );

  if (match.routeId === "/pull-requests") return "Change requests & issues";
  if (match.routeId === "/drafts") return "Drafts";
  if (match.routeId === "/analytics") return "Analytics";
  if (match.routeId === "/settings/devices") return "Devices";
  if (match.routeId.startsWith("/marketplace")) return "Marketplace";

  return match.routeId.startsWith("/settings") ? "Settings" : "Page not found";
}

function AgentPageIcon({ agentId }: { agentId: string }) {
  const { view } = useDesktopState();
  const agent =
    view.status === "ready" ? view.snapshot.bots.find((bot) => bot.id === agentId) : undefined;

  return agent ? (
    <AgentAvatar avatar={botAvatar(agent)} className="size-3.5 shrink-0" />
  ) : (
    <IconAgent aria-hidden="true" className="size-3.5 shrink-0" />
  );
}

export function PageIcon({ match }: { match: PageMatch }) {
  if (match.routeId === "/agents/$agentId")
    return <AgentPageIcon agentId={match.paramsError ? "" : match.params.agentId} />;

  const Icon =
    match.routeId === "/"
      ? IconEditSmall1
      : match.routeId === "/missions/$missionId"
        ? IconChatBubble7
        : match.routeId === "/pull-requests"
          ? IconPullRequest
          : match.routeId === "/drafts"
            ? IconNoteText
            : match.routeId === "/analytics"
              ? IconPieChart1
              : match.routeId.startsWith("/marketplace")
                ? IconStore1
                : match.routeId === "/settings/devices"
                  ? IconDevices
                  : match.routeId.startsWith("/settings")
                    ? IconSettingsGear2
                    : IconCompassRound;

  return <Icon aria-hidden="true" className="size-3.5 shrink-0" />;
}
