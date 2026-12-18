import type { Database } from "@chef/database";
import type { Command, Snapshot } from "@chef/protocol";
import { Schema } from "effect";

import { RepositoryError } from "../projects/repositories";

export class MissionOwners {
  private readonly creators = new Map<string, string | null>();

  async load(store: Pick<Database, "missionCreators">): Promise<void> {
    for (const mission of await store.missionCreators()) this.record(mission.id, mission.createdBy);
  }

  record(missionId: string, createdBy: string | null): void {
    this.creators.set(missionId, createdBy);
  }

  ownedBy(missionId: string, userId: string): boolean {
    return this.creators.get(missionId) === userId;
  }
}

export function visibleSnapshot(snapshot: Snapshot, userId: string): Snapshot {
  const missions = snapshot.missions.filter((mission) => mission.createdBy === userId);
  const missionIds = new Set(missions.map((mission) => mission.id));
  const drafts = snapshot.drafts.filter((draft) => draft.createdBy === userId);
  const draftIds = new Set(drafts.map((draft) => draft.id));
  const visible = <Item extends { readonly missionId: string | null }>(
    items: ReadonlyArray<Item>,
  ) => items.filter((item) => item.missionId !== null && missionIds.has(item.missionId));

  return {
    ...snapshot,
    missions,
    threads: visible(snapshot.threads),
    sessions: visible(snapshot.sessions),
    activity: visible(snapshot.activity),
    chatActivity: [],
    waitingApprovals: visible(snapshot.waitingApprovals),
    agentConversations: visible(snapshot.agentConversations),
    heldMessages: visible(snapshot.heldMessages),
    drafts,
    draftAssists: snapshot.draftAssists.filter((assist) => draftIds.has(assist.draftId)),
    lastMissionId:
      snapshot.lastMissionId !== null && missionIds.has(snapshot.lastMissionId)
        ? snapshot.lastMissionId
        : null,
  };
}

type TargetStore = Pick<
  Database,
  "missionCreators" | "threadMission" | "sessionMission" | "draftCreator"
>;

const missing = () => new RepositoryError("This mission no longer exists.");

const Targets = Schema.Struct({
  missionId: Schema.optional(Schema.NullOr(Schema.String)),
  missionIds: Schema.optional(Schema.Array(Schema.String)),
  threadId: Schema.optional(Schema.String),
  sessionId: Schema.optional(Schema.String),
  draftId: Schema.optional(Schema.String),
});

const decodeTargets = Schema.decodeUnknownSync(Targets);

export async function assertOwnTargets(
  store: TargetStore,
  userId: string,
  command: Command,
): Promise<void> {
  if (command.type === "send-agent-message" || command.type === "agent-chat")
    throw new RepositoryError("Agent chats are only available to this machine's owner.");

  const targets = decodeTargets(command);
  const missionIds = new Set<string>(targets.missionIds);

  if (targets.missionId) missionIds.add(targets.missionId);

  for (const resolved of await Promise.all([
    targets.threadId === undefined ? undefined : store.threadMission(targets.threadId),
    targets.sessionId === undefined ? undefined : store.sessionMission(targets.sessionId),
  ])) {
    if (resolved === null) throw missing();
    if (resolved !== undefined) missionIds.add(resolved);
  }

  if (targets.draftId !== undefined) {
    const draft = await store.draftCreator(targets.draftId);

    if (draft?.createdBy !== userId) throw new RepositoryError("This draft no longer exists.");
  }

  if (missionIds.size === 0) return;

  const creators = await store.missionCreators([...missionIds]);

  if (creators.length !== missionIds.size || creators.some((row) => row.createdBy !== userId))
    throw missing();
}
