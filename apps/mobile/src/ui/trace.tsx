import {
  type AgentTraceView,
  agentTrace,
  formatClock,
  formatDuration,
  type TraceKind,
  kindOf,
  type TraceStep,
} from "@chef/client-runtime/agent-trace";
import { cookingPhrase } from "@chef/client-runtime/cooking-phrases";
import { effortStepText } from "@chef/client-runtime/effort-step";
import type { PrimaryActivity } from "@chef/client-runtime/thread-projection";
import { worktreeSetupToolName } from "@chef/domain";
import { memo, useEffect, useState } from "react";

import type { IconName } from "./icon";
import {
  EarlierStepsView,
  TraceBlockView,
  TraceNoteView,
  TraceStepView,
  WorkTraceView,
} from "./trace-view";

const kindIcons = {
  thought: "reasoning",
  narration: "note",
  effort: "gauge",
  mission: "git-fork",
  learned: "memory-add",
  notice: "info",
  stopped: "stop-circle",
  command: "terminal",
  read: "file-code",
  edit: "file-edit",
  write: "file-add",
  search: "search-code",
  list: "folder-open",
  web: "globe-stand",
  plan: "checklist",
  skill: "skill",
  agent: "agent",
  message: "agent-chat",
  interface: "artifact",
  delegate: "handoff",
  subagent: "subagent",
  tool: "tool",
} as const satisfies Record<TraceKind, IconName>;

function useElapsed(startedAt: number, live: boolean): string {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [live]);

  return formatClock((now - startedAt) / 1000);
}

const isLive = ({ outcome }: AgentTraceView) => outcome === "working" || outcome === "waiting";

export function useTraceLabel(view: AgentTraceView): string {
  const live = isLive(view);
  const elapsed = useElapsed(view.startedAt, live);

  if (view.outcome === "waiting") return "Waiting for your approval";

  return live
    ? `${view.current?.title ?? cookingPhrase(view.finished)} · ${elapsed}`
    : outcomeText(view);
}

function outcomeText(view: AgentTraceView): string {
  const took = formatDuration(((view.endedAt ?? view.startedAt) - view.startedAt) / 1000);

  if (view.outcome === "failed") return `Failed after ${took}`;
  if (view.outcome === "stopped") return `Stopped after ${took}`;
  if (view.outcome === "interrupted") return `Interrupted after ${took}`;

  return `Worked for ${took}`;
}

function StepDetails({ step }: { readonly step: TraceStep }) {
  if (step.kind === "tool") {
    if (step.tool === "message")
      return (
        <TraceBlockView
          label={`To ${step.recipient ?? "another agent"}`}
          text={step.message ?? ""}
        />
      );

    return (
      <>
        {step.command ? (
          <TraceBlockView label="Command" text={step.command} />
        ) : step.input ? (
          <TraceBlockView label="Input" text={step.input} />
        ) : null}
        <TraceBlockView
          label={step.status === "failed" ? "Error" : "Output"}
          text={step.output?.trim() || (step.note ?? "No output")}
        />
      </>
    );
  }

  if (step.kind === "effort") return <TraceNoteView>{effortStepText(step.change)}</TraceNoteView>;

  if (step.kind === "entry")
    return (
      <TraceNoteView selectable>
        {step.entry.kind === "delegation"
          ? step.entry.text || step.entry.mission
          : (step.summary ?? step.title)}
      </TraceNoteView>
    );

  return <TraceNoteView selectable>{step.text.trim() || "Nothing was kept."}</TraceNoteView>;
}

function Step({ step, defaultOpen }: { readonly step: TraceStep; readonly defaultOpen?: boolean }) {
  return (
    <TraceStepView
      title={step.title}
      summary={step.summary}
      icon={kindIcons[kindOf(step)]}
      state={step.status === "active" || step.status === "failed" ? step.status : "done"}
      defaultOpen={defaultOpen}
    >
      <StepDetails step={step} />
    </TraceStepView>
  );
}

const shownSteps = 12;

export function ThinkingSteps({ steps }: { readonly steps: ReadonlyArray<TraceStep> }) {
  const [all, setAll] = useState(false);
  const earlier = all ? 0 : Math.max(0, steps.length - shownSteps);

  return (
    <>
      {earlier > 0 ? <EarlierStepsView count={earlier} onShow={() => setAll(true)} /> : null}
      {steps
        .slice(earlier)
        .map((step) =>
          (step.kind === "thought" || step.kind === "narration") && step.text.trim() ? (
            <StepDetails key={step.id} step={step} />
          ) : (
            <Step key={step.id} step={step} />
          ),
        )}
    </>
  );
}

export function WorktreeSetup({ activity }: { readonly activity: PrimaryActivity }) {
  return agentTrace(activity).steps.map((step) =>
    step.kind === "tool" && step.toolName === worktreeSetupToolName ? (
      <Step key={step.id} step={step} defaultOpen={step.status !== "complete"} />
    ) : null,
  );
}

export const WorkTrace = memo(function WorkTrace({
  activity,
}: {
  readonly activity: PrimaryActivity;
}) {
  const [open, setOpen] = useState(false);
  const view = agentTrace(activity);
  const label = useTraceLabel(view);

  return (
    <WorkTraceView
      outcome={
        view.outcome === "working" || view.outcome === "waiting" || view.outcome === "failed"
          ? view.outcome
          : "ended"
      }
      label={label}
      open={open}
      onToggle={() => setOpen((shown) => !shown)}
    >
      {open ? <ThinkingSteps steps={view.steps} /> : null}
    </WorkTraceView>
  );
});
