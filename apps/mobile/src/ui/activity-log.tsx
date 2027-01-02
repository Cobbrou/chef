import {
  exchangeRecipient,
  exchangeSender,
  exchangeSummary,
  type ExchangeItem,
  transcriptBlocks,
} from "@chef/client-runtime/agent-exchange";
import { agentLine } from "@chef/client-runtime/agent-line";
import { isLogged } from "@chef/client-runtime/chat-bubbles";
import { ownerChangeParts } from "@chef/client-runtime/owner-change";
import type {
  AgentLearned,
  Delegation,
  OwnerChange,
  SentAgentMessage,
  StartedMission,
  ThreadMessage,
  ThreadProjection,
} from "@chef/client-runtime/thread-projection";
import {
  agentChangeLabel,
  agentMessageStopReason,
  type AgentReference,
  botAvatar,
  pullRequestWakeUpSummary,
} from "@chef/domain";
import type { Snapshot } from "@chef/protocol";
import { openBrowserAsync } from "expo-web-browser";
import { useMemo } from "react";

import { ActivityLogView } from "./activity-log-view";
import { AvatarImage } from "./avatar";
import { Banner } from "./feedback";
import { WithdrawnInterfaceView } from "./generative-ui-view";
import { WorkTrace } from "./trace";
import {
  ExchangedMessageView,
  ExchangeView,
  HandOffRowView,
  HandOffsView,
  LearnedView,
  MarkerView,
  ReportRowView,
  TasksView,
  TaskView,
} from "./transcript-view";

type Entry = ThreadProjection["entries"][number];

type HandOff = Delegation | StartedMission;

const handOffOf = (entry: Entry): HandOff | null =>
  entry.kind === "delegation" || entry.kind === "started-mission" ? entry : null;

type ActivityLogProps = {
  readonly entries: ReadonlyArray<Entry>;
  readonly missionId: string | null;
  readonly owner: AgentReference | null;
  readonly snapshot: Snapshot | null;
  readonly onOpenMission: (missionId: string) => void;
  readonly onOpenChange: (changeId: string) => void;
};

const avatarOf = (botId: string, snapshot: Snapshot | null) =>
  botAvatar(snapshot?.bots.find((bot) => bot.id === botId) ?? { id: botId, avatar: null });

function HandOffs({
  items,
  snapshot,
  onOpenMission,
}: {
  readonly items: ReadonlyArray<HandOff>;
} & Pick<ActivityLogProps, "snapshot" | "onOpenMission">) {
  return (
    <HandOffsView>
      {items.map((item) => {
        if (item.kind === "delegation")
          return (
            <HandOffRowView
              key={item.id}
              icon={item.subagent ? "subagent" : "handoff"}
              title={item.mission}
              status={item.status}
              disabled
              onPress={() => undefined}
            />
          );

        const mission = snapshot?.missions.find((known) => known.id === item.missionId);
        const activity = snapshot?.activity.find((known) => known.missionId === item.missionId);

        return (
          <HandOffRowView
            key={item.id}
            icon="git-fork"
            title={mission?.name ?? "Deleted mission"}
            status={mission ? (activity?.status ?? "completed") : undefined}
            disabled={!mission}
            onPress={() => onOpenMission(item.missionId)}
          />
        );
      })}
    </HandOffsView>
  );
}

function ownerChangeText(change: OwnerChange, name: string): string {
  const { lead, trail } = ownerChangeParts(change);
  const words = `${lead} ${name}${trail}`;

  return change.note ? `${words}: ${change.note}` : words;
}

function ExchangeDetails({
  item,
  recipient,
  snapshot,
  onOpenMission,
}: {
  readonly item: ExchangeItem;
  readonly recipient: AgentReference | null;
} & Pick<ActivityLogProps, "snapshot" | "onOpenMission">) {
  if (item.kind === "report")
    return (item.entry.context?.reports ?? []).map((report) => (
      <ReportRowView
        key={report.reportId}
        name={report.name}
        kind={report.kind}
        onPress={() => onOpenMission(report.missionId)}
      />
    ));

  const from = exchangeSender(item);
  const to = exchangeRecipient(item, recipient);
  const text =
    item.kind === "sent"
      ? (item.entry.text ?? "Its text wasn’t kept.")
      : item.kind === "received"
        ? item.entry.text
        : ownerChangeText(item.entry, "this mission");

  return (
    <ExchangedMessageView
      avatar={
        from.botId === null ? null : (
          <AvatarImage avatar={avatarOf(from.botId, snapshot)} size={18} />
        )
      }
      from={from.name}
      to={to?.name}
      text={text}
    />
  );
}

function Exchange({
  items,
  recipient,
  snapshot,
  onOpenMission,
}: {
  readonly items: ReadonlyArray<ExchangeItem>;
  readonly recipient: AgentReference | null;
} & Pick<ActivityLogProps, "snapshot" | "onOpenMission">) {
  const missionName = (id: string) =>
    snapshot?.missions.find((mission) => mission.id === id)?.name ?? "a deleted mission";

  const summary = exchangeSummary(items, {
    recipient,
    mission: missionName,
    handOff: (change) => ownerChangeText(change, missionName(change.missionId)),
  });

  return (
    <ExchangeView summary={summary}>
      {items.map((item) => (
        <ExchangeDetails
          key={item.entry.id}
          item={item}
          recipient={recipient}
          snapshot={snapshot}
          onOpenMission={onOpenMission}
        />
      ))}
    </ExchangeView>
  );
}

function StoppedMessage({ entry }: { readonly entry: SentAgentMessage }) {
  const target = entry.target.type === "agent" ? entry.target.name : "a mission";

  return (
    <MarkerView icon="stop-circle">
      Chef stopped {entry.sender.name} messaging {target}:{" "}
      {entry.stopped ? agentMessageStopReason(entry.stopped) : ""}. A message from you starts fresh.
    </MarkerView>
  );
}

export function Learned({
  entry,
  onPress,
}: {
  readonly entry: AgentLearned;
  readonly onPress?: () => void;
}) {
  return (
    <LearnedView
      skill={entry.change.kind === "skill"}
      label={agentChangeLabel(entry.change)}
      summary={entry.change.summary}
      undone={entry.undone}
      onPress={onPress}
    />
  );
}

function Tasks({ tasks }: { readonly tasks: Extract<Entry, { kind: "tasks" }>["tasks"] }) {
  const done = tasks.filter((task) => task.status === "done").length;

  return (
    <TasksView done={done} total={tasks.length}>
      {tasks.map((task) => (
        <TaskView key={task.title} title={task.title} status={task.status} />
      ))}
    </TasksView>
  );
}

function PullRequestNews({
  message,
  answerer,
}: {
  readonly message: ThreadMessage;
  readonly answerer: string | null;
}) {
  const wakeUps = message.context?.pullRequests ?? [];
  const [first] = wakeUps;

  return (
    <MarkerView
      icon="pull-request"
      onPress={first ? () => void openBrowserAsync(first.url) : undefined}
    >
      {wakeUps.map(pullRequestWakeUpSummary).join("; ")}. {agentLine(answerer, "is on it")}.
    </MarkerView>
  );
}

function LoggedEntry({
  entry,
  missionId,
  owner,
  snapshot,
  onOpenChange,
}: { readonly entry: Entry } & Omit<ActivityLogProps, "entries" | "onOpenMission">) {
  switch (entry.kind) {
    case "activity":
      return <WorkTrace activity={entry} />;
    case "message":
      return entry.context?.pullRequests?.length ? (
        <PullRequestNews message={entry} answerer={owner?.name ?? null} />
      ) : (
        <MarkerView icon="info">{entry.text}</MarkerView>
      );
    case "interface":
      return <WithdrawnInterfaceView title={entry.title} />;
    case "notice":
      return entry.level === "error" ? (
        <Banner tone="bad" icon="warning" title="Something went wrong" detail={entry.text} />
      ) : (
        <MarkerView icon={entry.level === "warning" ? "warning" : "info"}>{entry.text}</MarkerView>
      );
    case "owner-changed":
      return (
        <MarkerView icon="handoff">
          {ownerChangeText(
            entry,
            entry.missionId === missionId
              ? "this mission"
              : (snapshot?.missions.find((mission) => mission.id === entry.missionId)?.name ??
                  "a deleted mission"),
          )}
        </MarkerView>
      );
    case "agent-message":
      return <StoppedMessage entry={entry} />;
    case "agent-learned":
      return <Learned entry={entry} onPress={() => onOpenChange(entry.changeId)} />;
    case "tasks":
      return <Tasks tasks={entry.tasks} />;
    case "rule-proposal":
    case "delegation":
    case "started-mission":
      return null;
  }
}

export function ActivityLog({ entries, ...props }: ActivityLogProps) {
  const blocks = useMemo(() => transcriptBlocks(entries.filter(isLogged), handOffOf), [entries]);

  const rows = blocks.flatMap((block) => {
    if (block.kind === "entry")
      return [<LoggedEntry key={block.entry.id} entry={block.entry} {...props} />];

    if (block.kind === "exchange")
      return [
        <Exchange
          key={block.exchange.id}
          items={block.exchange.items}
          recipient={props.owner}
          snapshot={props.snapshot}
          onOpenMission={props.onOpenMission}
        />,
      ];

    return props.missionId === null
      ? [
          <HandOffs
            key={block.id}
            items={block.items}
            snapshot={props.snapshot}
            onOpenMission={props.onOpenMission}
          />,
        ]
      : [];
  });

  return rows.length > 0 ? <ActivityLogView>{rows}</ActivityLogView> : null;
}
