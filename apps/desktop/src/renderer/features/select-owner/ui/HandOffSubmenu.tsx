import { IconArrowShareRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowShareRight";
import { botAvailableIn, type Mission, noAgentLabel } from "@chef/domain";
import type { ComponentType, ReactNode } from "react";
import { toast } from "sonner";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { missionOwner, ownerKey } from "../model/owner";
import { OwnerIcon } from "./OwnerIcon";

export type HandOffMenuParts = {
  Sub: ComponentType<{ children?: ReactNode }>;
  SubTrigger: ComponentType<{ children?: ReactNode }>;
  SubContent: ComponentType<{ className?: string; children?: ReactNode }>;
  RadioGroup: ComponentType<{
    value?: unknown;
    onValueChange?: (value: string) => void;
    children?: ReactNode;
  }>;
  RadioItem: ComponentType<{ value: string; closeOnClick?: boolean; children?: ReactNode }>;
};

export function HandOffSubmenu({
  mission,
  parts: { Sub, SubTrigger, SubContent, RadioGroup, RadioItem },
}: {
  mission: Pick<Mission, "id" | "name" | "projectId" | "ownerBotId">;
  parts: HandOffMenuParts;
}) {
  const { view } = useDesktopState();
  const bots = view.status === "ready" ? view.snapshot.bots : [];
  const owner = missionOwner(mission, bots);
  const options = [
    { botId: null, name: noAgentLabel, title: "Plain Pi answers", owner: undefined },
    ...bots
      .filter(
        (bot) =>
          bot.archivedAt === null &&
          (bot.id === owner?.id || botAvailableIn(bot, mission.projectId)),
      )
      .map((bot) => ({ botId: bot.id, name: bot.name, title: bot.title, owner: bot })),
  ];

  function handOff(key: string) {
    const chosen = options.find((option) => ownerKey(option.botId) === key);

    if (!chosen || chosen.botId === (owner?.id ?? null)) return;

    void desktop
      .request({ type: "hand-off-mission", missionId: mission.id, ownerBotId: chosen.botId })
      .catch((failure) =>
        toast.error(`Couldn't hand off ${mission.name}`, { description: userMessage(failure) }),
      );
  }

  return (
    <Sub>
      <SubTrigger>
        <IconArrowShareRight aria-hidden="true" />
        Hand off
      </SubTrigger>
      <SubContent className="w-60">
        <RadioGroup value={ownerKey(owner?.id ?? null)} onValueChange={handOff}>
          {options.map((option) => (
            <RadioItem key={ownerKey(option.botId)} value={ownerKey(option.botId)} closeOnClick>
              <OwnerIcon owner={option.owner} className="size-6" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{option.name}</span>
                <span className="truncate text-xs text-muted-foreground">{option.title}</span>
              </span>
            </RadioItem>
          ))}
        </RadioGroup>
      </SubContent>
    </Sub>
  );
}
