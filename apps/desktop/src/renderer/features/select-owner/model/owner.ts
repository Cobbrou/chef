import type { Bot, Mission } from "@chef/domain";

export const noOwnerKey = "none";

export const ownerKey = (botId: string | null) => botId ?? noOwnerKey;

export function availableOwner(
  ownerBotId: string | null,
  bots: ReadonlyArray<Pick<Bot, "id">>,
): string | null {
  return bots.some((bot) => bot.id === ownerBotId) ? ownerBotId : null;
}

export function missionOwner<B extends Pick<Bot, "id" | "archivedAt">>(
  mission: Pick<Mission, "ownerBotId">,
  bots: ReadonlyArray<B>,
): B | undefined {
  return mission.ownerBotId === null
    ? undefined
    : bots.find((bot) => bot.id === mission.ownerBotId && bot.archivedAt === null);
}
