import { forgeCopy } from "@chef/client-runtime/forge-copy";
import type { AiFinding, AiReview, ForgeItemTarget } from "@chef/domain";
import { useMemo, useState } from "react";

import { userMessage } from "../../../shared/api";
import { aiReviewPublication, type AiReviewPublication } from "../lib/ai-review";
import { useItemFiles } from "../model/use-item-files";
import { useItem } from "./item-context";
import { itemNoun } from "./item-parts";
import {
  ChangedFilesLoadView,
  PublishAiReviewView,
  PublishedCommentView,
  PublishFormView,
} from "./PublishAiReviewView";

function Preview({
  review,
  findings,
  publication,
  onDone,
}: {
  review: AiReview;
  findings: ReadonlyArray<AiFinding>;
  publication: AiReviewPublication;
  onDone(): void;
}) {
  const { detail, aiReviews, announce, refresh } = useItem();
  const [body, setBody] = useState(publication.body);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const { comments } = publication;
  const empty = !body.trim() && comments.length === 0;

  async function publish() {
    if (sending || empty) return;
    setSending(true);
    setError(undefined);

    try {
      await aiReviews.run({
        type: "publish-ai-review",
        reviewId: review.id,
        findingIds: findings.map((finding) => finding.id),
        body,
        comments,
      });

      announce("AI review published.");
      void refresh();
      onDone();
    } catch (failure) {
      setError(`The AI review wasn’t published. ${userMessage(failure)}`);
      setSending(false);
    }
  }

  return (
    <PublishFormView
      body={body}
      comments={comments.length}
      forgeName={forgeCopy(detail.provider).name}
      sending={sending}
      error={error}
      onBodyChange={setBody}
      onPublish={() => void publish()}
      onCancel={onDone}
    >
      {comments.map((comment) => (
        <PublishedCommentView
          key={`${comment.path}:${comment.line}:${comment.body}`}
          path={comment.path}
          line={comment.line}
          body={comment.body}
        />
      ))}
    </PublishFormView>
  );
}

function Composer({
  target,
  review,
  findings,
  headCommit,
  onDone,
}: {
  target: ForgeItemTarget;
  review: AiReview;
  findings: ReadonlyArray<AiFinding>;
  headCommit: string;
  onDone(): void;
}) {
  const { load, retry } = useItemFiles(target, headCommit);
  const { files } = load;
  const [chosen] = useState(findings);
  const publication = useMemo(
    () =>
      files && aiReviewPublication(review, chosen, review.headCommit === headCommit ? files : []),
    [review, chosen, files, headCommit],
  );

  if (publication)
    return <Preview review={review} findings={chosen} publication={publication} onDone={onDone} />;

  return <ChangedFilesLoadView error={load.error} onRetry={retry} />;
}

export function PublishAiReview({
  target,
  review,
  findings,
  headCommit,
  open,
  onOpenChange,
}: {
  target: ForgeItemTarget;
  review: AiReview;
  findings: ReadonlyArray<AiFinding>;
  headCommit: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { detail } = useItem();

  return (
    <PublishAiReviewView
      noun={itemNoun(detail)}
      viewer={detail.viewer.name}
      open={open}
      onOpenChange={onOpenChange}
    >
      {open && (
        <Composer
          target={target}
          review={review}
          findings={findings}
          headCommit={headCommit}
          onDone={() => onOpenChange(false)}
        />
      )}
    </PublishAiReviewView>
  );
}
