import { IconArchive } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArchive";
import { IconDotGrid1x3Horizontal } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconDotGrid1x3Horizontal";
import { IconEmail2Check } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEmail2Check";
import { IconEmail2Unread } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEmail2Unread";
import { IconPencil } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPencil";
import { IconTrashCan } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCan";
import {
  isMissionUnread,
  type PullRequest,
  type Mission,
  type MissionActivity,
  type WorkspacePullRequest,
} from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@chef/ui/components/context-menu";
import { DotMatrixStatus, type DotMatrixStatusState } from "@chef/ui/components/dot-matrix-status";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@chef/ui/components/hover-card";
import { Kbd } from "@chef/ui/components/kbd";
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from "@chef/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import {
  type ComponentType,
  Fragment,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { toast } from "sonner";

import { missionStatus } from "../entities/mission";
import { ArchiveMissionDialog, useArchiveMission } from "../features/archive-mission";
import { DeleteMissionDialog } from "../features/delete-mission";
import { RenameMissionDialog } from "../features/rename-mission";
import { HandOffSubmenu, type HandOffMenuParts, missionOwner } from "../features/select-owner";
import { desktop, useDesktopState } from "../shared/api";
import { forgeCopy } from "../shared/lib/forge-copy";
import {
  clickShortcutLabel,
  matchesClickShortcut,
  useKeybinds,
  usePullRequestStore,
  workspacesKey,
  type ClickShortcut,
} from "../shared/model";
import { MissionHoverCard } from "./MissionHoverCard";
import { pullRequestLook, pullRequestStates } from "./pull-request-state";

type ActivityStatus = MissionActivity["status"];

type FoundPullRequest = PullRequest & { provider: WorkspacePullRequest["provider"] };

function useMissionPullRequests(mission: Mission): ReadonlyArray<WorkspacePullRequest> {
  const workspaces = workspacesKey(mission);
  const load = usePullRequestStore((store) => store.missions[mission.id]);
  const stale = !load || load.workspaces !== workspaces || load.stale;

  useEffect(() => {
    if (workspaces && stale) usePullRequestStore.getState().load(mission.id, workspaces);
  }, [mission.id, workspaces, stale]);

  return load?.workspaces === workspaces ? (load.pullRequests ?? []) : [];
}

const foundPullRequests = (
  entries: ReadonlyArray<WorkspacePullRequest>,
): ReadonlyArray<FoundPullRequest> =>
  entries.flatMap((entry) =>
    entry.result.status === "found"
      ? [{ ...entry.result.pullRequest, provider: entry.provider }]
      : [],
  );

function PullRequestIcon({ pullRequest }: { pullRequest: FoundPullRequest | undefined }) {
  if (!pullRequest) return null;
  const { color, Icon } = pullRequestLook(pullRequest);

  return <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${color}`} />;
}

const contextMenuParts: HandOffMenuParts = {
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent,
  RadioGroup: ContextMenuRadioGroup,
  RadioItem: ContextMenuRadioItem,
};

const dropdownMenuParts: HandOffMenuParts = {
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
  RadioGroup: DropdownMenuRadioGroup,
  RadioItem: DropdownMenuRadioItem,
};

type MissionMenuAction = {
  label: string;
  Icon: typeof IconArchive;
  separated?: boolean;
  destructive?: boolean;
  onSelect(event: MouseEvent): void;
  onContextMenu?(event: MouseEvent): void;
};

function modifierClick(shortcut: ClickShortcut, normal: () => void, quick: () => void) {
  return {
    onClick: (event: MouseEvent) => (matchesClickShortcut(event, shortcut) ? quick() : normal()),
    onContextMenu: (event: MouseEvent) => {
      const macControlClick =
        shortcut.includes("ctrl") && event.button === 0 && matchesClickShortcut(event, shortcut);

      if (!macControlClick) return;
      event.preventDefault();
      quick();
    },
  };
}

function MissionMenuItems({
  actions,
  Item,
  Separator,
}: {
  actions: ReadonlyArray<MissionMenuAction>;
  Item: ComponentType<{
    variant?: "default" | "destructive";
    onClick?: (event: MouseEvent) => void;
    onContextMenu?: (event: MouseEvent) => void;
    children?: ReactNode;
  }>;
  Separator: ComponentType;
}) {
  return actions.map(({ label, Icon, separated, destructive, onSelect, onContextMenu }) => (
    <Fragment key={label}>
      {separated && <Separator />}
      <Item
        variant={destructive ? "destructive" : "default"}
        onClick={onSelect}
        onContextMenu={onContextMenu}
      >
        <Icon aria-hidden="true" />
        {label}
      </Item>
    </Fragment>
  ));
}

// SAFETY: a row shows only the Mission's status glyph, title and first change request; its hover card and accessible description spell out the owner, repositories and the reason it needs attention.
export function MissionNavigationItem({
  mission,
  activity,
  current,
  projectLabel,
}: {
  mission: Mission;
  activity: ActivityStatus | undefined;
  current: boolean;
  // SAFETY: a list mixing Missions of several Projects names each one's Project in its accessible description.
  projectLabel?: string;
}) {
  const { setOpenMobile } = useSidebar();
  const descriptionId = useId();
  const workspacePullRequests = useMissionPullRequests(mission);
  const pullRequests = foundPullRequests(workspacePullRequests);
  const [dialog, setDialog] = useState<"rename" | "archive" | "delete" | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const { view, server } = useDesktopState();
  const offline = server !== null && server.status !== "connected";
  const { keybinds } = useKeybinds();
  const { archive } = useArchiveMission(mission);
  const archiveClick = modifierClick(
    keybinds.quickArchive,
    () => setDialog("archive"),
    () => void archive(),
  );

  const unread = isMissionUnread(mission, view.status === "ready" ? view.snapshot.threads : []);
  const owner = view.status === "ready" ? missionOwner(mission, view.snapshot.bots) : undefined;
  const ownedBy = owner && `Owned by ${owner.name}`;
  const status = missionStatus(activity !== undefined);
  const attention =
    activity === "awaiting-approval"
      ? "Waiting for your approval"
      : unread && !current && !activity
        ? "Finished since you last looked"
        : undefined;

  const glyph: DotMatrixStatusState =
    activity === "awaiting-approval"
      ? "attention"
      : activity
        ? "busy"
        : attention
          ? "unread"
          : "idle";

  const [pullRequest] = pullRequests;
  const pullRequestLabel = pullRequest
    ? `${forgeCopy(pullRequest.provider).Request} ${pullRequestStates[pullRequest.state].label.toLowerCase()}`
    : "No pull request";

  const description = [
    projectLabel,
    mission.name,
    server && (offline ? `${server.name} is offline` : `On ${server.name}`),
    ownedBy,
    status,
    pullRequestLabel,
    attention,
  ]
    .filter(Boolean)
    .join(" · ");

  const editing: ReadonlyArray<MissionMenuAction> = [
    { label: "Rename", Icon: IconPencil, onSelect: () => setDialog("rename") },
    {
      label: unread ? "Mark as read" : "Mark as unread",
      Icon: unread ? IconEmail2Check : IconEmail2Unread,
      onSelect: () =>
        void desktop
          .navigate({ type: "set-mission-read", missionId: mission.id, read: unread })
          .catch(() =>
            toast.error(
              unread
                ? "Couldn't mark the mission as read."
                : "Couldn't mark the mission as unread.",
            ),
          ),
    },
  ];

  const removing: ReadonlyArray<MissionMenuAction> = [
    {
      label: "Archive",
      Icon: IconArchive,
      separated: true,
      onSelect: archiveClick.onClick,
      onContextMenu: archiveClick.onContextMenu,
    },
    { label: "Delete", Icon: IconTrashCan, destructive: true, onSelect: () => setDialog("delete") },
  ];

  return (
    <SidebarMenuItem
      className="group/mission-row"
      data-menu-open={dropdownOpen || contextMenuOpen ? "" : undefined}
    >
      <ContextMenu onOpenChange={setContextMenuOpen}>
        <HoverCard>
          <SidebarMenuButton
            size="sm"
            isActive={current}
            aria-describedby={descriptionId}
            render={
              <HoverCardTrigger
                delay={1000}
                render={
                  <ContextMenuTrigger
                    render={
                      <Link
                        to="/missions/$missionId"
                        params={{ missionId: mission.id }}
                        aria-current={current ? "page" : undefined}
                        aria-label={owner ? `${mission.name}, owned by ${owner.name}` : undefined}
                        onClick={() => setOpenMobile(false)}
                      />
                    }
                  />
                }
              />
            }
          >
            {offline ? (
              <span className="flex shrink-0 opacity-50">
                <DotMatrixStatus state={glyph} />
              </span>
            ) : (
              <DotMatrixStatus state={glyph} />
            )}
            <span
              className={
                offline
                  ? "min-w-0 flex-1 truncate text-sidebar-foreground/40"
                  : attention
                    ? "min-w-0 flex-1 truncate font-medium"
                    : current
                      ? "min-w-0 flex-1 truncate"
                      : "min-w-0 flex-1 truncate text-sidebar-foreground/60"
              }
            >
              {mission.name}
            </span>
            {server && (
              <span
                aria-hidden="true"
                className={
                  offline
                    ? "max-w-20 shrink-0 truncate text-xs text-sidebar-foreground/40"
                    : "max-w-20 shrink-0 truncate text-xs text-sidebar-foreground/60"
                }
              >
                {server.name}
              </span>
            )}
            <span
              aria-hidden="true"
              className="flex shrink-0 items-center justify-end gap-1.5 group-focus-within/mission-row:invisible group-focus-within/mission-row:w-10 group-hover/mission-row:invisible group-hover/mission-row:w-10 group-data-menu-open/mission-row:invisible group-data-menu-open/mission-row:w-10"
            >
              <PullRequestIcon pullRequest={pullRequest} />
            </span>
          </SidebarMenuButton>
          <HoverCardContent side="right" align="start" sideOffset={12} className="w-72">
            <MissionHoverCard
              mission={mission}
              state={glyph}
              owner={owner}
              pullRequests={workspacePullRequests}
            />
          </HoverCardContent>
        </HoverCard>
        <ContextMenuContent>
          <MissionMenuItems
            actions={editing}
            Item={ContextMenuItem}
            Separator={ContextMenuSeparator}
          />
          <HandOffSubmenu mission={mission} parts={contextMenuParts} />
          <MissionMenuItems
            actions={removing}
            Item={ContextMenuItem}
            Separator={ContextMenuSeparator}
          />
        </ContextMenuContent>
      </ContextMenu>
      <span id={descriptionId} hidden>
        {description}
      </span>
      <div className="absolute top-0.5 right-1 hidden items-center gap-0.5 group-focus-within/mission-row:flex group-hover/mission-row:flex group-data-menu-open/mission-row:flex">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Archive ${mission.name}`}
                {...archiveClick}
              />
            }
          >
            <IconArchive aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>
            Archive · <Kbd>{clickShortcutLabel(keybinds.quickArchive)}</Kbd> skips confirmation
          </TooltipContent>
        </Tooltip>
        <DropdownMenu onOpenChange={setDropdownOpen}>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`More actions for ${mission.name}`}
              />
            }
          >
            <IconDotGrid1x3Horizontal aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-44">
            <MissionMenuItems
              actions={editing}
              Item={DropdownMenuItem}
              Separator={DropdownMenuSeparator}
            />
            <HandOffSubmenu mission={mission} parts={dropdownMenuParts} />
            <MissionMenuItems
              actions={removing}
              Item={DropdownMenuItem}
              Separator={DropdownMenuSeparator}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <RenameMissionDialog
        mission={mission}
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
      />
      <ArchiveMissionDialog
        mission={mission}
        open={dialog === "archive"}
        onOpenChange={(open) => setDialog(open ? "archive" : null)}
      />
      <DeleteMissionDialog
        mission={mission}
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
      />
    </SidebarMenuItem>
  );
}
