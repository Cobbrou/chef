import { IconArrowShareRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowShareRight";
import { IconBubble2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconBubble2";
import { IconChainLink1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChainLink1";
import { IconCircleCheck } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleCheck";
import { IconCircleInfo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleInfo";
import { IconCircleX } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleX";
import { IconCommits } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCommits";
import { IconEyeOpen } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEyeOpen";
import { IconFlag1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFlag1";
import { IconForkCode } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconForkCode";
import { IconMerged } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMerged";
import { IconPencil } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPencil";
import { IconPullRequest } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequest";
import { IconPullRequestClosedSimple } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPullRequestClosedSimple";
import { IconRecord } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconRecord";
import { IconTag } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTag";
import { IconUserRemove } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconUserRemove";
import type {
  ForgeEventKind,
  ForgeItemDetail,
  ForgeReviewVerdict,
  ForgeTimelineEntry,
} from "@chef/domain";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { OwnerIcon } from "../../../features/select-owner";
import type { ItemMission } from "../model/use-item-missions";
import { useItem } from "./item-context";
import { Ago, LabelBadge, Person } from "./item-parts";

type EventEntry = Extract<ForgeTimelineEntry, { type: "event" }>;

type ReviewEntry = Extract<ForgeTimelineEntry, { type: "review" }>;

type EventIcon = { Icon: typeof IconTag; color?: string };

const eventIcons: Record<ForgeEventKind, EventIcon> = {
  committed: { Icon: IconCommits },
  labeled: { Icon: IconTag },
  unlabeled: { Icon: IconTag },
  assigned: { Icon: IconArrowShareRight },
  unassigned: { Icon: IconUserRemove },
  "review-requested": { Icon: IconEyeOpen },
  closed: { Icon: IconPullRequestClosedSimple, color: "text-destructive" },
  reopened: { Icon: IconPullRequest, color: "text-diff-added-foreground" },
  merged: { Icon: IconMerged, color: "text-chart-2" },
  ready: { Icon: IconPullRequest, color: "text-diff-added-foreground" },
  draft: { Icon: IconPullRequest },
  "force-pushed": { Icon: IconCommits },
  renamed: { Icon: IconPencil },
  milestoned: { Icon: IconFlag1 },
  referenced: { Icon: IconChainLink1 },
  note: { Icon: IconCircleInfo },
};

const verdictIcons: Record<ForgeReviewVerdict, EventIcon> = {
  approved: { Icon: IconCircleCheck, color: "text-diff-added-foreground" },
  "changes-requested": { Icon: IconCircleX, color: "text-destructive" },
  commented: { Icon: IconBubble2 },
  dismissed: { Icon: IconCircleX },
};

export const verdictLabels: Record<ForgeReviewVerdict, string> = {
  approved: "approved these changes",
  "changes-requested": "requested changes",
  commented: "reviewed",
  dismissed: "left a review that was dismissed",
};

function eventIcon({ event }: EventEntry, kind: ForgeItemDetail["kind"]): EventIcon {
  if (kind === "issue" && event === "closed") return { Icon: IconCircleCheck };
  if (kind === "issue" && event === "reopened")
    return { Icon: IconRecord, color: "text-diff-added-foreground" };

  return eventIcons[event];
}

const Strong = ({ children }: { children: ReactNode }) => (
  <span className="font-medium wrap-break-word text-foreground">{children}</span>
);

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
    {children}
  </code>
);

function eventCopy(entry: EventEntry, item: ForgeItemDetail): ReactNode {
  const { detail, label, author } = entry;
  const you = item.viewer.name;
  const who = detail === you ? "you" : <Strong>{detail ?? "someone"}</Strong>;
  const suffix = detail ? ` ${detail}` : "";

  switch (entry.event) {
    case "committed":
      return item.provider === "github" ? (
        <>
          {"pushed "}
          <Code>{entry.id.slice(0, 7)}</Code> <Strong>{detail}</Strong>
        </>
      ) : (
        `pushed${suffix || " new commits"}`
      );
    case "labeled":
    case "unlabeled":
      return (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {entry.event === "labeled" ? "added" : "removed"}
          {label ? <LabelBadge label={label} /> : <Strong>{detail ?? "a label"}</Strong>}
        </span>
      );
    case "assigned":
      return detail !== null && detail === author ? "took this on" : <>assigned {who}</>;
    case "unassigned":
      return <>unassigned {who}</>;
    case "review-requested":
      return <>asked {who} to review</>;
    case "closed":
      return `closed this${suffix}`;
    case "reopened":
      return `reopened this${suffix}`;
    case "merged":
      return item.provider === "github" && detail ? (
        <>
          {"merged this into "}
          <Code>{detail}</Code>
        </>
      ) : (
        `merged this${suffix}`
      );
    case "ready":
      return "marked this as ready for review";
    case "draft":
      return "turned this back into a draft";
    case "force-pushed":
      return detail ? (
        <>
          {"force-pushed "}
          <Code>{detail}</Code>
        </>
      ) : (
        "force-pushed the branch"
      );
    case "renamed":
      return (
        <>
          changed the title to <Strong>{detail}</Strong>
        </>
      );
    case "milestoned":
      return (
        <>
          added this to <Strong>{detail ?? "a milestone"}</Strong>
        </>
      );
    case "referenced":
      return (
        <>
          mentioned this in <Strong>{detail ?? "another item"}</Strong>
        </>
      );
    case "note":
      return detail ?? "updated this";
  }
}

function EventLine({
  icon,
  timestamp,
  children,
}: {
  icon: ReactNode;
  timestamp: string;
  children: ReactNode;
}) {
  const { now } = useItem();

  return (
    <div className="flex min-w-0 items-center gap-3 px-4 text-sm text-muted-foreground">
      <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">{children}</p>
      <span className="shrink-0 text-xs">
        <Ago timestamp={timestamp} now={now} />
      </span>
    </div>
  );
}

export function TimelineEvent({ entry }: { entry: EventEntry }) {
  const { detail } = useItem();
  const { Icon, color = "" } = eventIcon(entry, detail.kind);

  return (
    <EventLine
      icon={<Icon aria-hidden="true" className={`size-4 ${color}`} />}
      timestamp={entry.createdAt}
    >
      <Person name={entry.author} />
      <span className="min-w-0">{eventCopy(entry, detail)}</span>
    </EventLine>
  );
}

export function VerdictEvent({ entry }: { entry: ReviewEntry }) {
  const { Icon, color = "" } = verdictIcons[entry.verdict];

  return (
    <EventLine
      icon={<Icon aria-hidden="true" className={`size-4 ${color}`} />}
      timestamp={entry.createdAt}
    >
      <Person name={entry.author} />
      <span>{verdictLabels[entry.verdict]}</span>
    </EventLine>
  );
}

export function MissionEvent({
  entry: { mission, owner },
  startedAt,
}: {
  entry: ItemMission;
  startedAt: string;
}) {
  return (
    <EventLine
      icon={
        owner ? (
          <OwnerIcon owner={owner} className="size-4" />
        ) : (
          <IconForkCode aria-hidden="true" className="size-4" />
        )
      }
      timestamp={startedAt}
    >
      <span>{owner ? `You started a mission with ${owner.name}` : "You started a mission"}</span>
      <Link
        to="/missions/$missionId"
        params={{ missionId: mission.id }}
        className="min-w-0 truncate font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {mission.name}
      </Link>
    </EventLine>
  );
}
