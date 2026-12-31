import type { AiFinding } from "@chef/domain";
import { useState } from "react";

import { useReviewDraftStore, type DraftComment } from "../model/review-drafts";
import { AiFindingCard } from "./AiFindingCard";
import { useItem } from "./item-context";
import { DraftCommentView, LineCommentsView, LineWriteBoxView } from "./LineCommentsView";
import { ThreadConversation, type ThreadEntry } from "./ReviewThread";
import { WriteBox } from "./WriteBox";

export type LineNote = {
  threads: ReadonlyArray<ThreadEntry>;
  drafts: ReadonlyArray<DraftComment>;
  findings: ReadonlyArray<AiFinding>;
  writing: boolean;
};

function Draft({ draft }: { draft: DraftComment }) {
  const { itemId, detail } = useItem();
  const [editing, setEditing] = useState(false);

  if (editing)
    return (
      <LineWriteBoxView>
        <WriteBox
          label="Edit comment"
          placeholder="Comment on this line"
          initialBody={draft.body}
          sendLabel="Save"
          failure="Your comment wasn’t saved."
          autoFocus
          onCancel={() => setEditing(false)}
          onSend={(body) => {
            useReviewDraftStore.getState().commentRewritten(itemId, draft.id, body);
            setEditing(false);
          }}
        />
      </LineWriteBoxView>
    );

  return (
    <DraftCommentView
      author={detail.viewer.name}
      body={draft.body}
      onEdit={() => setEditing(true)}
      onRemove={() => useReviewDraftStore.getState().commentDiscarded(itemId, draft.id)}
    />
  );
}

export function LineComments({
  note,
  line,
  reviewId,
  onDraft,
  onCancel,
}: {
  note: LineNote;
  reviewId?: string;
  line: number;
  onDraft(body: string): void;
  onCancel(): void;
}) {
  return (
    <LineCommentsView>
      {note.threads.map((thread) => (
        <ThreadConversation key={thread.id} thread={thread} />
      ))}
      {reviewId &&
        note.findings.map((finding) => (
          <AiFindingCard key={finding.id} reviewId={reviewId} finding={finding} />
        ))}
      {note.drafts.map((draft) => (
        <Draft key={draft.id} draft={draft} />
      ))}
      {note.writing && (
        <LineWriteBoxView>
          <WriteBox
            label={`Comment on line ${line}`}
            placeholder="Comment on this line"
            sendLabel="Add to review"
            failure="Your comment wasn’t added."
            autoFocus
            onSend={onDraft}
            onCancel={onCancel}
          />
        </LineWriteBoxView>
      )}
    </LineCommentsView>
  );
}
