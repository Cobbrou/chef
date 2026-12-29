import type { Mission } from "@chef/domain";
import type { BadgeTone, MissionBadge } from "@usechef/plugin-sdk/app";
import type { ReactNode } from "react";

import type { AddedMissionBadge } from "./contributions";
import { usePluginHost } from "./host";
import { usePluginMission } from "./live-data";
import { PluginPart, PluginPartIcon } from "./PluginPart";

const tones: Record<BadgeTone, string> = {
  neutral: "text-muted-foreground",
  success: "text-diff-added-foreground",
  warning: "text-diff-modified-foreground",
  danger: "text-diff-removed-foreground",
};

const useBadges = () => usePluginHost((state) => state.additions.missionBadges);

export const useHasMissionBadges = (): boolean => useBadges().length > 0;

export function MissionBadgeEntries({
  mission,
  children,
}: {
  mission: Mission;
  children(badge: MissionBadge, added: AddedMissionBadge): ReactNode;
}) {
  const shown = usePluginMission(mission);

  return useBadges().map((added) => (
    <PluginPart key={added.key} onFailure={added.onFailure}>
      <added.Reading mission={shown}>{(badge) => children(badge, added)}</added.Reading>
    </PluginPart>
  ));
}

export function MissionBadges({
  mission,
  id,
  icons = false,
}: {
  mission: Mission;
  id?: string;
  icons?: boolean;
}) {
  if (!useHasMissionBadges()) return null;

  return (
    <span
      id={id}
      className={
        icons
          ? "relative flex max-w-14 shrink-0 items-center gap-1.5 overflow-hidden empty:hidden"
          : "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs empty:hidden"
      }
    >
      <MissionBadgeEntries mission={mission}>
        {({ label, icon, tone = "neutral" }, { title, onFailure }) => (
          <span
            title={icons ? `${title}: ${label}` : undefined}
            className={`flex min-w-0 items-center gap-1 ${icons ? "shrink-0" : ""} ${tones[tone]}`}
          >
            <PluginPartIcon part={{ icon, onFailure }} className="size-3.5 shrink-0" />
            <span className={icons ? "sr-only" : "truncate"}>
              {title}: {label}
            </span>
          </span>
        )}
      </MissionBadgeEntries>
    </span>
  );
}
