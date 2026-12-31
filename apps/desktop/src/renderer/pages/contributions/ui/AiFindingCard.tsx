import { findingPlace } from "@chef/client-runtime/forge-item-prompts";
import type { AiFinding } from "@chef/domain";
import { useState } from "react";

import { ResponseMarkdown } from "../../../shared/ui/markdown";
import { isOpenFinding } from "../lib/ai-review";
import {
  AiFindingCardView,
  DismissFindingView,
  FindingDetailView,
  FindingEvidenceView,
} from "./AiFindingCardView";
import { useItem } from "./item-context";
import { WriteBox } from "./WriteBox";

export function AiFindingCard({
  reviewId,
  finding,
  selected,
  onSelectedChange,
  onOpenFile,
}: {
  reviewId: string;
  finding: AiFinding;
  selected?: boolean;
  onSelectedChange?(selected: boolean): void;
  onOpenFile?(): void;
}) {
  const { aiReviews, announce } = useItem();
  const [dismissing, setDismissing] = useState(false);

  return (
    <AiFindingCardView
      severity={finding.severity}
      state={finding.state}
      title={finding.title}
      place={findingPlace(finding)}
      published={finding.publishedAt !== null}
      selected={selected}
      onSelectedChange={onSelectedChange}
      onOpenFile={onOpenFile}
    >
      {finding.dismissedReason !== null && (
        <FindingDetailView label="Why it was dismissed" text={finding.dismissedReason} />
      )}
      {isOpenFinding(finding) && (
        <>
          <ResponseMarkdown text={finding.problem} />
          <FindingDetailView label="Suggestion" text={finding.suggestion} />
          {finding.rule && <FindingDetailView label="Repository rule" text={finding.rule} />}
          {finding.evidence && (
            <FindingEvidenceView
              command={finding.evidence.command}
              output={finding.evidence.output}
            />
          )}
          {finding.unverifiedReason && (
            <FindingDetailView label="Why it wasn’t checked" text={finding.unverifiedReason} />
          )}
          {dismissing ? (
            <WriteBox
              label={`Why dismiss ${finding.title}`}
              placeholder="Why isn’t this a problem?"
              sendLabel="Dismiss"
              failure="The finding wasn’t dismissed."
              autoFocus
              onCancel={() => setDismissing(false)}
              onSend={async (reason) => {
                await aiReviews.run({
                  type: "dismiss-ai-finding",
                  reviewId,
                  findingId: finding.id,
                  reason,
                });

                announce("Finding dismissed.");
                setDismissing(false);
              }}
            />
          ) : (
            <DismissFindingView title={finding.title} onDismiss={() => setDismissing(true)} />
          )}
        </>
      )}
    </AiFindingCardView>
  );
}
