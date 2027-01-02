import { isLogged } from "@chef/client-runtime/chat-bubbles";
import type { Delegation, StartedMission } from "@chef/client-runtime/thread-projection";
import type { AgentReference } from "@chef/domain";
import { router } from "expo-router";
import { useState } from "react";

import type { EnvironmentView } from "../model/environments";
import { environmentParam } from "../model/use-environments";
import { openMission } from "../model/use-mission-actions";
import type { ThreadState } from "../model/use-thread";
import { ActivityLog } from "../ui/activity-log";
import {
  MissionActivityView,
  NoActivityView,
  RunRowView,
  StartedMissionView,
  WorkSectionView,
} from "./activity-view";
import { LearnedChange } from "./learned-change";

export type Work = {
  readonly missions: ReadonlyArray<StartedMission>;
  readonly subagents: ReadonlyArray<Delegation>;
  readonly delegated: ReadonlyArray<Delegation>;
};

export function workOf(thread: Pick<ThreadState, "entries">): Work {
  const folded = thread.entries.flatMap((entry) =>
    entry.kind === "activity"
      ? entry.steps.flatMap((step) => (step.kind === "entry" ? [step.entry] : []))
      : entry.kind === "delegation" || entry.kind === "started-mission"
        ? [entry]
        : [],
  );

  const runs = folded.flatMap((entry) => (entry.kind === "delegation" ? [entry] : []));

  return {
    missions: folded.flatMap((entry) => (entry.kind === "started-mission" ? [entry] : [])),
    subagents: runs.filter((run) => run.subagent),
    delegated: runs.filter((run) => !run.subagent),
  };
}

export const workCount = ({ missions, subagents, delegated }: Work): number =>
  missions.length + subagents.length + delegated.length;

export function MissionActivityTab({
  environment,
  missionId,
  work,
  entries,
  owner,
}: {
  readonly environment: EnvironmentView;
  readonly missionId: string;
  readonly work: Work;
  readonly entries: ThreadState["entries"];
  readonly owner: AgentReference | null;
}) {
  const { snapshot } = environment;
  const [change, setChange] = useState<string | null>(null);

  if (workCount(work) === 0 && !entries.some(isLogged)) return <NoActivityView />;

  const runs = (title: string, list: ReadonlyArray<Delegation>) =>
    list.length === 0 ? null : (
      <WorkSectionView title={title} count={list.length}>
        {list.map((run) => (
          <RunRowView
            key={run.id}
            kind={run.subagent ? "subagent" : "handoff"}
            title={run.mission}
            status={run.status}
            onOpen={() =>
              router.push({
                pathname: "/env/[environmentId]/mission/[missionId]/run",
                params: {
                  environmentId: environmentParam(environment),
                  missionId,
                  runId: run.id,
                },
              })
            }
          />
        ))}
      </WorkSectionView>
    );

  return (
    <MissionActivityView>
      {work.missions.length > 0 ? (
        <WorkSectionView title="Started missions" count={work.missions.length}>
          {work.missions.map((started) => {
            const mission = snapshot?.missions.find((entry) => entry.id === started.missionId);
            const activity = snapshot?.activity.find(
              (entry) => entry.missionId === started.missionId,
            );

            return (
              <StartedMissionView
                key={started.id}
                name={mission?.name}
                status={mission ? (activity?.status ?? "completed") : undefined}
                onOpen={
                  mission ? () => openMission(environmentParam(environment), mission.id) : undefined
                }
              />
            );
          })}
        </WorkSectionView>
      ) : null}
      {runs("Sub-agents", work.subagents)}
      {runs("Delegated missions", work.delegated)}
      <ActivityLog
        entries={entries}
        missionId={missionId}
        owner={owner}
        snapshot={snapshot}
        onOpenMission={(id) => openMission(environmentParam(environment), id)}
        onOpenChange={setChange}
      />
      <LearnedChange environment={environment} changeId={change} onClose={() => setChange(null)} />
    </MissionActivityView>
  );
}
