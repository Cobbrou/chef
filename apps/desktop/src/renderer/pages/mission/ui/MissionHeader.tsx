import { IconDotGrid1x3Horizontal } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconDotGrid1x3Horizontal";
import { noAgentLabel, type Mission } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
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
import { useEffect, type ReactNode } from "react";

import { autoEffortLabel, effortLabels } from "../../../entities/agent-model";
import { useAccountModels } from "../../../features/select-model";
import { missionOwner, OwnerIcon } from "../../../features/select-owner";
import { useDesktopState } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import { missionRunSettings } from "../model/run-settings";

// SAFETY: the header is one line on every mission screen: the mission's name, then the model and effort it runs with, then its owner. Branch, workspaces and cost sit behind "⋯".
export function MissionHeader({ mission, details }: { mission: Mission; details: ReactNode }) {
  return (
    <header className="flex min-h-11 min-w-0 shrink-0 items-center gap-2 border-b px-4">
      <h1 className="min-w-0 flex-1 truncate text-sm font-medium" title={mission.name}>
        {mission.name}
      </h1>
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
