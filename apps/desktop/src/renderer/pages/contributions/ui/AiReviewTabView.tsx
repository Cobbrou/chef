import { plural } from "@chef/client-runtime/plural";
import { Alert, AlertDescription } from "@chef/ui/components/alert";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import { Label } from "@chef/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Skeleton } from "@chef/ui/components/skeleton";
import { Textarea } from "@chef/ui/components/textarea";
import { useId, type ReactNode } from "react";

import { ResponseMarkdown } from "../../../shared/ui/markdown";
import { Ago } from "./item-parts";

export function ReviewerOptionView({ agentId, name }: { agentId: string; name: string }) {
  return <SelectItem value={agentId}>{name}</SelectItem>;
}

export function StartAiReviewView({
  agentId,
  agentName,
  agents,
  note,
  noteLimit,
  again,
  busy,
  error,
  onAgentChange,
  onNoteChange,
  onStart,
  onCancel,
}: {
  agentId?: string;
  agentName?: string;
  agents?: ReactNode;
  note: string;
  noteLimit: number;
  again: boolean;
  busy: boolean;
  error?: string;
  onAgentChange(agentId: string): void;
  onNoteChange(note: string): void;
  onStart(): void;
  onCancel?(): void;
}) {
  const id = useId();

  return (
    <form
      aria-label="Start an AI review"
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
    >
      {agentId !== undefined && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-agent`}>Agent</Label>
          <Select
            items={[{ value: agentId, label: agentName }]}
            value={agentId}
            disabled={busy}
            onValueChange={(value) => {
              if (value !== null) onAgentChange(value);
            }}
          >
            <SelectTrigger id={`${id}-agent`} className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>{agents}</SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-note`}>Note (optional)</Label>
        <Textarea
          id={`${id}-note`}
          placeholder="What should the agent look at first?"
          maxLength={noteLimit}
          value={note}
          disabled={busy}
          onChange={(event) => onNoteChange(event.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" loading={busy}>
          {again ? "Run again" : "Start AI review"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function ReviewApprovalView({
  agentName,
  toolName,
  detail,
  reason,
  busy,
  onAllow,
  onDeny,
}: {
  agentName: string;
  toolName: string;
  detail: string;
  reason: string | null;
  busy: boolean;
  onAllow(): void;
  onDeny(): void;
}) {
  return (
    <div
      role="group"
      aria-label="Approval needed"
      className="flex min-w-0 flex-col gap-2 border-t pt-3"
    >
      <p className="weight-semibold">{`${agentName} wants to use ${toolName}`}</p>
      <pre className="max-h-40 overflow-auto rounded-control border p-3 font-mono text-caption whitespace-pre-wrap wrap-break-word">
        {detail}
      </pre>
      {reason && <p className="text-muted-foreground">{reason}</p>}
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={onAllow}>
          Allow once
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={onDeny}>
          Deny
        </Button>
      </div>
    </div>
  );
}

export function RunningReviewView({
  agentName,
  activity,
  busy,
  error,
  approval,
  onStop,
}: {
  agentName: string;
  activity: string | null;
  busy: boolean;
  error?: string;
  approval?: ReactNode;
  onStop(): void;
}) {
  return (
    <section
      aria-label="AI review in progress"
      className="flex min-w-0 flex-col gap-3 rounded-container border px-4 py-3 text-body"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <p role="status" className="weight-semibold">{`${agentName} is reviewing…`}</p>
          <p className="truncate text-caption text-muted-foreground">{activity ?? "Working"}</p>
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={onStop}>
          Stop
        </Button>
      </div>
      {approval}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

export function OpenFindingsView({
  total,
  selected,
  publishable,
  handOff,
  children,
  onFix,
  onPublish,
}: {
  total: number;
  selected: number;
  publishable: number;
  handOff: ReactNode;
  children?: ReactNode;
  onFix?(): void;
  onPublish?(): void;
}) {
  if (total === 0) return <p className="text-body text-muted-foreground">No open findings.</p>;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-body text-muted-foreground tabular-nums">
          {`${selected} of ${plural(total, "finding")} selected`}
        </p>
        {onFix && (
          <Button variant="outline" size="sm" disabled={selected === 0} onClick={onFix}>
            Fix in a mission
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" disabled={selected === 0}>
                Send to an agent
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-48">
            {handOff}
          </DropdownMenuContent>
        </DropdownMenu>
        {onPublish && (
          <Button size="sm" disabled={publishable === 0} onClick={onPublish}>
            Publish…
          </Button>
        )}
      </div>
      <ul
        aria-label="AI review findings"
        className="flex min-w-0 flex-col divide-y rounded-container border"
      >
        {children}
      </ul>
    </>
  );
}

export function ClosedFindingsView({ children }: { children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-body weight-semibold">Dismissed and resolved</h3>
      <ul
        aria-label="Dismissed and resolved findings"
        className="flex min-w-0 flex-col divide-y rounded-container border"
      >
        {children}
      </ul>
    </section>
  );
}

export function CompletedReviewView({
  clean,
  openFindings,
  agentName,
  commit,
  finishedAt,
  now,
  outdated,
  fromFork,
  summary,
  restart,
  children,
  onRestart,
}: {
  clean: boolean;
  openFindings: number;
  agentName: string;
  commit: string;
  finishedAt: string;
  now: number;
  outdated: boolean;
  fromFork: boolean;
  summary?: string;
  restart?: ReactNode;
  children: ReactNode;
  onRestart?(): void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section aria-label="AI review result" className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-body">
          <h2 className="weight-semibold">
            {clean ? "No problems found" : plural(openFindings, "open finding")}
          </h2>
          <span className="text-muted-foreground">{`by ${agentName} on ${commit}`}</span>
          <Ago timestamp={finishedAt} now={now} verb="finished" />
          {outdated && (
            <Badge variant="solid" color="amber">
              Out of date
            </Badge>
          )}
          {onRestart && (
            <Button variant="outline" size="sm" className="ms-auto" onClick={onRestart}>
              Run again…
            </Button>
          )}
        </div>
        {outdated && (
          <p className="text-body text-muted-foreground">
            New commits arrived after this AI review. Its lines may have moved.
          </p>
        )}
        {fromFork && (
          <p className="text-body text-muted-foreground">
            This change comes from a fork, so the agent read its code without running it.
          </p>
        )}
        {summary !== undefined && <ResponseMarkdown text={summary} />}
        {restart}
      </section>
      {children}
    </div>
  );
}

export function NoReviewView({
  noun,
  open,
  children,
}: {
  noun: string;
  open: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <p className="max-w-xl text-body text-pretty text-muted-foreground">
        {open
          ? `An agent reads this ${noun} in its own checkout, checks what it can and lists the problems it finds. Nothing is published until you choose to.`
          : `This ${noun} is no longer open, so it can’t have an AI review.`}
      </p>
      {children}
    </>
  );
}

export function AiReviewTabView({
  loading,
  error,
  running,
  ended,
  failed = false,
  children,
}: {
  loading: boolean;
  error?: string;
  running?: ReactNode;
  ended?: string;
  failed?: boolean;
  children?: ReactNode;
}) {
  if (loading)
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Loading the AI review…</span>
        <Skeleton className="h-24" />
      </div>
    );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{`Couldn’t load the AI review. ${error}`}</AlertDescription>
        </Alert>
      )}
      {running}
      {ended !== undefined && (
        <Alert variant={failed ? "destructive" : "default"} role="alert">
          <AlertDescription>{ended}</AlertDescription>
        </Alert>
      )}
      {children}
    </div>
  );
}
