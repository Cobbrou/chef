import type { AiFindingSeverity, AiFindingState } from "@chef/domain";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import { Checkbox } from "@chef/ui/components/checkbox";
import type { ReactNode } from "react";

import { ResponseMarkdown } from "../../../shared/ui/markdown";

const severities = {
  blocker: { label: "Blocker", color: "red" },
  major: { label: "Major", color: "amber" },
  minor: { label: "Minor", color: "gray" },
} as const satisfies Record<AiFindingSeverity, { label: string; color: string }>;

const states: Record<AiFindingState, string> = {
  confirmed: "Confirmed",
  unverified: "Unverified",
  dismissed: "Dismissed",
  resolved: "Resolved",
};

export function FindingDetailView({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-caption weight-semibold text-muted-foreground">{label}</h4>
      <ResponseMarkdown text={text} />
    </div>
  );
}

export function FindingEvidenceView({ command, output }: { command: string; output: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-caption weight-semibold text-muted-foreground">Evidence</h4>
      <pre className="max-h-64 overflow-auto rounded-control border p-3 font-mono text-caption whitespace-pre-wrap wrap-break-word">
        {`$ ${command}\n${output}`}
      </pre>
    </div>
  );
}

export function DismissFindingView({ title, onDismiss }: { title: string; onDismiss(): void }) {
  return (
    <Button
      variant="ghost"
      size="xs"
      className="self-start"
      aria-label={`Dismiss ${title}`}
      onClick={onDismiss}
    >
      Dismiss…
    </Button>
  );
}

export function AiFindingCardView({
  severity,
  state,
  title,
  place,
  published,
  selected,
  children,
  onSelectedChange,
  onOpenFile,
}: {
  severity: AiFindingSeverity;
  state: AiFindingState;
  title: string;
  place: string;
  published: boolean;
  selected?: boolean;
  children?: ReactNode;
  onSelectedChange?(selected: boolean): void;
  onOpenFile?(): void;
}) {
  const { label, color } = severities[severity];

  return (
    <article
      aria-label={`${label}: ${title}`}
      className="flex min-w-0 flex-col gap-3 px-4 py-3 text-body"
    >
      <header className="flex min-w-0 flex-wrap items-center gap-2">
        {onSelectedChange && (
          <Checkbox
            checked={selected}
            aria-label={`Select ${title}`}
            onCheckedChange={onSelectedChange}
          />
        )}
        <Badge variant="solid" color={color}>
          {label}
        </Badge>
        <h3 className="min-w-0 flex-1 weight-semibold wrap-break-word">{title}</h3>
        <Badge variant="outline">{states[state]}</Badge>
        {published && <Badge variant="outline">Published</Badge>}
      </header>
      {onOpenFile ? (
        <Button
          variant="link"
          size="xs"
          className="max-w-full self-start"
          aria-label={`Open ${place}`}
          onClick={onOpenFile}
        >
          <span className="truncate font-mono">{place}</span>
        </Button>
      ) : (
        <span className="sr-only">{place}</span>
      )}
      {children}
    </article>
  );
}
