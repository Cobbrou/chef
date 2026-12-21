import { IconChatBubble7 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChatBubble7";
import { IconChevronDownSmall } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronDownSmall";
import { IconDotGrid1x3Horizontal } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconDotGrid1x3Horizontal";
import { IconPencil } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPencil";
import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import {
  isThreadUnread,
  noAgentLabel,
  type Mission,
  type MissionActivity,
  type Thread,
} from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@chef/ui/components/popover";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import { autoEffortLabel, effortLabels } from "../../../entities/agent-model";
import { useAccountModels } from "../../../features/select-model";
import { missionOwner, OwnerIcon } from "../../../features/select-owner";
import { desktop, useDesktopState } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import { RenameDialog } from "../../../shared/ui/rename-dialog";
import { WorkStatus } from "../../../widgets/chat-transcript";
import { missionRunSettings } from "../model/run-settings";

export type Conversation = Pick<Thread, "id" | "lastActivityAt" | "lastReadAt"> & {
  name: string;
  status: MissionActivity["status"] | undefined;
};

// SAFETY: an unnamed thread is numbered in creation order, so its name stays put as others are added.
export function missionConversations(
  mission: Mission,
  threads: ReadonlyArray<Thread>,
  activity: ReadonlyArray<MissionActivity>,
): Conversation[] {
  const owned = threads.filter((thread) => thread.missionId === mission.id);
  const listed =
    owned.length > 0
      ? owned
      : [
          {
            id: mission.id,
            name: null,
            lastActivityAt: mission.lastActivityAt,
            lastReadAt: mission.lastReadAt,
          },
        ];

  return listed.map((thread, index) => ({
    id: thread.id,
    name: thread.name ?? `Conversation ${index + 1}`,
    lastActivityAt: thread.lastActivityAt,
    lastReadAt: thread.lastReadAt,
    status: activity.find((entry) => entry.threadId === thread.id)?.status,
  }));
}

// SAFETY: the header is one line on every mission screen: the conversation shown, which is also the menu to switch conversations or start one, then the model and effort the mission runs with, then the mission's owner. Branch, workspaces and cost sit behind "⋯".
export function MissionHeader({
  mission,
  conversations,
  conversationId,
  onConversationChange,
  details,
}: {
  mission: Mission;
  conversations: ReadonlyArray<Conversation>;
  conversationId: string | null;
  onConversationChange(threadId: string): void;
  details: ReactNode;
}) {
  return (
    <header className="flex min-h-11 min-w-0 shrink-0 items-center gap-2 border-b px-4">
      <h1 className="sr-only">{mission.name}</h1>
      <div className="flex min-w-0 flex-1 items-center">
        {conversationId && (
          <ConversationPicker
            missionId={mission.id}
            conversations={conversations}
            conversationId={conversationId}
            onConversationChange={onConversationChange}
          />
        )}
      </div>
      <MissionRunModel mission={mission} />
      <MissionOwnerLink mission={mission} />
      <Popover>
        <PopoverTrigger
          render={
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Mission details" />
          }
        >
          <IconDotGrid1x3Horizontal aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="max-h-(--available-height) w-96 max-w-(--available-width)"
        >
          <ScrollArea
            className="flex min-h-0 flex-col"
            viewportProps={{ role: "region", "aria-label": "Mission details" }}
          >
            <div className="space-y-4 p-1">
              <PopoverHeader>
                <PopoverTitle>Mission details</PopoverTitle>
              </PopoverHeader>
              <MissionParent mission={mission} />
              {details}
            </div>
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </header>
  );
}

function MissionRunModel({ mission }: { mission: Mission }) {
  const { view } = useDesktopState();
  const loadAccountModels = useEnvironmentStore((state) => state.loadAccountModels);
  const catalog = useAccountModels(mission.agentAccountId);

  useEffect(() => {
    if (mission.agentAccountId) loadAccountModels(mission.agentAccountId);
  }, [mission.agentAccountId, loadAccountModels]);

  if (view.status !== "ready" || !mission.agentAccountId) return null;

  const owner = missionOwner(mission, view.snapshot.bots);
  const { model, effort } = missionRunSettings(mission, owner, catalog.default);
  const entry = catalog.all.find((item) => item.id === model);
  const name = entry?.name ?? model ?? "Default model";
  const noEffort = catalog.loaded && entry !== undefined && entry.effortLevels.length === 0;
  const level =
    noEffort || effort === null ? null : effort === "auto" ? autoEffortLabel : effortLabels[effort];

  const effortText = noEffort ? null : (level ?? "Default");

  return (
    <p
      className="flex max-w-56 min-w-0 shrink items-center gap-1 px-2 text-sm text-muted-foreground"
      aria-label={`Model: ${name}${effortText === null ? "" : `, effort: ${effortText}`}`}
    >
      <span className="truncate">{name}</span>
      {effortText !== null && (
        <>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{effortText}</span>
        </>
      )}
    </p>
  );
}

function MissionOwnerLink({ mission }: { mission: Mission }) {
  const { view } = useDesktopState();
  const owner = view.status === "ready" ? missionOwner(mission, view.snapshot.bots) : undefined;

  if (!owner)
    return (
      <span className="flex shrink-0 items-center gap-1.5 px-2 text-sm text-muted-foreground">
        <OwnerIcon owner={undefined} className="size-4" />
        <span className="sr-only">Owner: </span>
        <span>{noAgentLabel}</span>
      </span>
    );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Owner: ${owner.name}`}
            className="max-w-48 min-w-0 shrink"
            render={<Link to="/agents/$agentId" params={{ agentId: owner.id }} />}
          />
        }
      >
        <OwnerIcon owner={owner} className="size-5" />
        <span className="truncate">{owner.name}</span>
      </TooltipTrigger>
      <TooltipContent>Open {owner.name}'s chat</TooltipContent>
    </Tooltip>
  );
}

function MissionParent({ mission }: { mission: Mission }) {
  const { view } = useDesktopState();
  const parent =
    mission.parentMissionId === null || view.status !== "ready"
      ? undefined
      : view.snapshot.missions.find((item) => item.id === mission.parentMissionId);

  if (!parent) return null;

  return (
    <p className="text-xs text-muted-foreground">
      Started by{" "}
      <Link
        to="/missions/$missionId"
        params={{ missionId: parent.id }}
        className="text-foreground underline-offset-4 hover:underline"
      >
        {parent.name}
      </Link>
    </p>
  );
}

function ConversationPicker({
  missionId,
  conversations,
  conversationId,
  onConversationChange,
}: {
  missionId: string;
  conversations: ReadonlyArray<Conversation>;
  conversationId: string;
  onConversationChange(threadId: string): void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string>();
  const current = conversations.find((conversation) => conversation.id === conversationId);
  const name = current?.name ?? "Conversation";

  async function create() {
    if (creating) return;
    setCreating(true);
    setCreateError(undefined);

    try {
      onConversationChange(await desktop.createThread(missionId));
    } catch {
      setCreateError("Couldn't start a new conversation. Try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Conversation: ${name}`}
              className="-ms-1.5 min-w-0"
            />
          }
        >
          <IconChatBubble7 aria-hidden="true" data-icon="inline-start" />
          <span className="truncate">{name}</span>
          <IconChevronDownSmall aria-hidden="true" data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Conversations</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={conversationId}
              onValueChange={(next: string) => onConversationChange(next)}
            >
              {conversations.map((conversation) => {
                const unread = conversation.id !== conversationId && isThreadUnread(conversation);

                return (
                  <DropdownMenuRadioItem key={conversation.id} value={conversation.id} closeOnClick>
                    <span className="min-w-0 flex-1 truncate">{conversation.name}</span>
                    {conversation.status && (
                      <WorkStatus
                        status={
                          conversation.status === "awaiting-approval"
                            ? "awaiting-approval"
                            : "running"
                        }
                      />
                    )}
                    {unread && (
                      <span
                        role="img"
                        aria-label="Unread"
                        className="size-1.5 shrink-0 rounded-full bg-primary"
                      />
                    )}
                  </DropdownMenuRadioItem>
                );
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={creating} onClick={() => void create()}>
            <IconPlusMedium aria-hidden="true" />
            New conversation
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <IconPencil aria-hidden="true" />
            Rename conversation
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {createError && (
        <span role="alert" className="text-xs text-destructive">
          {createError}
        </span>
      )}
      <RenameDialog
        subject="conversation"
        maxLength={100}
        name={name}
        open={renaming}
        onOpenChange={setRenaming}
        onRename={async (next) => {
          await desktop.request({
            type: "rename-thread",
            missionId,
            threadId: conversationId,
            name: next,
          });
        }}
      />
    </>
  );
}
