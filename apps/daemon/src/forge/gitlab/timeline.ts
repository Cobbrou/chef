import type { ForgeEventKind, ForgeTimelineEntry } from "@chef/domain";
import { Match, Schema } from "effect";

import { itemLabels } from "./items";

const Person = Schema.Struct({ username: Schema.String });

const Position = Schema.Struct({
  old_path: Schema.optional(Schema.NullOr(Schema.String)),
  new_path: Schema.optional(Schema.NullOr(Schema.String)),
  old_line: Schema.optional(Schema.NullOr(Schema.Int)),
  new_line: Schema.optional(Schema.NullOr(Schema.Int)),
  head_sha: Schema.optional(Schema.NullOr(Schema.String)),
});

const Note = Schema.Struct({
  id: Schema.Int,
  body: Schema.String,
  author: Schema.NullOr(Person),
  created_at: Schema.String,
  system: Schema.Boolean,
  resolvable: Schema.optional(Schema.Boolean),
  resolved: Schema.optional(Schema.Boolean),
  position: Schema.optional(Schema.NullOr(Position)),
});

export const Discussions = Schema.Array(
  Schema.Struct({ id: Schema.String, notes: Schema.Array(Note) }),
);

const ResourceEvent = {
  id: Schema.Int,
  user: Schema.NullOr(Person),
  created_at: Schema.String,
};

export const LabelEvents = Schema.Array(
  Schema.Struct({
    ...ResourceEvent,
    action: Schema.String,
    label: Schema.NullOr(Schema.Struct({ name: Schema.String, color: Schema.String })),
  }),
);

export const StateEvents = Schema.Array(Schema.Struct({ ...ResourceEvent, state: Schema.String }));

export const MilestoneEvents = Schema.Array(
  Schema.Struct({
    ...ResourceEvent,
    action: Schema.String,
    milestone: Schema.NullOr(Schema.Struct({ title: Schema.String })),
  }),
);

type Discussion = (typeof Discussions.Type)[number];

type Entry<Type extends ForgeTimelineEntry["type"]> = Extract<ForgeTimelineEntry, { type: Type }>;

const timelineLimit = 100;

export const plainText = (text: string) =>
  text
    .replace(/<[^>]*>/g, "")
    .replace(/\{[+-]|[+-]\}/g, "")
    .replace(/\*+|~~/g, "")
    .replace(/(^|\s)_+(\S(?:.*?\S)?)_+(?=\s|$)/g, "$1$2")
    .trim();

type Happened = readonly [event: ForgeEventKind, detail: string | null];

const people = (text: string) =>
  [...text.matchAll(/@([\w.-]*\w)/g)].map(([, username]) => username).join(", ") || null;

const systemEvents: ReadonlyArray<{
  pattern: RegExp;
  events: (detail: string) => ReadonlyArray<Happened>;
}> = [
  {
    pattern: /^requested review from (.+?)(?: and removed review request for .+)?$/i,
    events: (detail) => [["review-requested", people(detail)]],
  },
  {
    pattern: /^assigned to (.+)$/i,
    events: (detail) => {
      const [added = "", removed] = detail.split(/ and unassigned /i);

      return [
        ["assigned", people(added)],
        ...(removed ? [["unassigned", people(removed)] as const] : []),
      ];
    },
  },
  {
    pattern: /^(?:unassigned|removed assignee)\s*(.*)$/i,
    events: (detail) => [["unassigned", people(detail)]],
  },
  { pattern: /^closed\b\s*(.*)$/i, events: (detail) => [["closed", detail || null]] },
  { pattern: /^reopened\b\s*(.*)$/i, events: (detail) => [["reopened", detail || null]] },
  { pattern: /^merged\b\s*(.*)$/i, events: (detail) => [["merged", detail || null]] },
  {
    pattern: /^(?:marked this merge request as ready|unmarked .*(?:draft|work in progress))/i,
    events: () => [["ready", null]],
  },
  {
    pattern: /^marked .* as (?:a )?(?:draft|work in progress)/i,
    events: () => [["draft", null]],
  },
  {
    pattern: /^changed milestone to %?(.+)$/i,
    events: (detail) => [["milestoned", detail.replace(/^"(.+)"$/, "$1")]],
  },
  { pattern: /^mentioned in (.+)$/i, events: (detail) => [["referenced", detail]] },
  { pattern: /^added (\d+ (?:new )?commits?)\b/i, events: (detail) => [["committed", detail]] },
];

function systemHappened(body: string): ReadonlyArray<Happened> {
  const line = body.trim().split(/\r?\n/)[0] ?? "";
  const title = /^changed title from \*\*.*\*\* to \*\*(.+)\*\*$/i.exec(line)?.[1];

  if (title) return [["renamed", title.replace(/\{[+-]|[+-]\}/g, "")]];
  const text = plainText(line);

  for (const { pattern, events } of systemEvents) {
    const match = pattern.exec(text);

    if (match) return events(match[1] ?? "");
  }

  return [["note", text || null]];
}

function systemEntries(note: typeof Note.Type): ReadonlyArray<ForgeTimelineEntry> {
  const entry = {
    id: String(note.id),
    author: note.author?.username ?? null,
    createdAt: note.created_at,
  };

  const verdict = /^approved this merge request/i.test(note.body)
    ? "approved"
    : /^requested changes/i.test(note.body)
      ? "changes-requested"
      : undefined;

  if (verdict) return [{ type: "review", ...entry, verdict, body: "" }];

  return systemHappened(note.body).map(([event, detail], index) => ({
    type: "event",
    ...entry,
    id: index === 0 ? entry.id : `${entry.id}-${index}`,
    event,
    detail,
    label: null,
  }));
}

function discussionEntries(
  discussion: Discussion,
  headCommit: string | null,
): ReadonlyArray<ForgeTimelineEntry> {
  const notes = discussion.notes.filter((note) => !note.system);
  const events = discussion.notes.filter((note) => note.system).flatMap(systemEntries);
  const first = notes[0];

  if (!first) return events;

  const entry = { author: first.author?.username ?? null, createdAt: first.created_at };
  const { position } = first;
  const resolvable = notes.filter((note) => note.resolvable);

  if (!position && resolvable.length === 0 && notes.length === 1)
    return [
      ...events,
      {
        type: "comment",
        id: String(first.id),
        ...entry,
        role: null,
        body: first.body,
        reactions: 0,
      },
    ];

  const side = position?.old_line && !position.new_line ? "old" : "new";

  return [
    ...events,
    {
      type: "thread",
      id: discussion.id,
      ...entry,
      path: (side === "new" ? position?.new_path : position?.old_path) ?? null,
      line: (side === "new" ? position?.new_line : position?.old_line) ?? null,
      side,
      diff: null,
      outdated: Boolean(position?.head_sha && headCommit && position.head_sha !== headCommit),
      resolved: resolvable.length > 0 && resolvable.every((note) => note.resolved),
      resolvable: resolvable.length > 0,
      comments: notes.map((note) => ({
        id: String(note.id),
        author: note.author?.username ?? null,
        createdAt: note.created_at,
        body: note.body,
      })),
    },
  ];
}

function resourceEntry(
  kind: string,
  source: { id: number; user: typeof Person.Type | null; created_at: string },
  event: ForgeEventKind,
  detail: string | null,
  label: Entry<"event">["label"] = null,
): Entry<"event"> {
  return {
    type: "event",
    id: `${kind}-${source.id}`,
    author: source.user?.username ?? null,
    createdAt: source.created_at,
    event,
    detail,
    label,
  };
}

const stateEvent = (state: string) =>
  Match.value(state).pipe(
    Match.withReturnType<ForgeEventKind | null>(),
    Match.whenOr("closed", "reopened", "merged", (event) => event),
    Match.orElse(() => null),
  );

export function timelineFrom(
  sources: {
    discussions: typeof Discussions.Type;
    labels: typeof LabelEvents.Type;
    states: typeof StateEvents.Type;
    milestones: typeof MilestoneEvents.Type;
  },
  headCommit: string | null,
): { timeline: ReadonlyArray<ForgeTimelineEntry>; timelineTruncated: boolean } {
  const entries = [
    ...sources.discussions.flatMap((discussion) => discussionEntries(discussion, headCommit)),
    ...sources.labels.flatMap((source) =>
      source.label
        ? itemLabels([source.label]).map((label) =>
            resourceEntry(
              "label",
              source,
              source.action === "remove" ? "unlabeled" : "labeled",
              label.name,
              label,
            ),
          )
        : [],
    ),
    ...sources.states.flatMap((source) => {
      const event = stateEvent(source.state);

      return event ? [resourceEntry("state", source, event, null)] : [];
    }),
    ...sources.milestones.map((source) =>
      source.action === "remove"
        ? resourceEntry(
            "milestone",
            source,
            "note",
            source.milestone ? `removed milestone ${source.milestone.title}` : "removed milestone",
          )
        : resourceEntry("milestone", source, "milestoned", source.milestone?.title ?? null),
    ),
  ].toSorted((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));

  return {
    timeline: entries.slice(-timelineLimit),
    timelineTruncated: entries.length > timelineLimit,
  };
}
