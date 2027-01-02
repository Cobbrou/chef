import { type ChatBubble, chatBubbles } from "@chef/client-runtime/chat-bubbles";
import { unmentionedAttachments, unnamedAgent } from "@chef/client-runtime/mentions";
import { reactionOf, waitingReactions } from "@chef/client-runtime/reactions";
import { formatFullDate } from "@chef/client-runtime/relative-time";
import type {
  PrimaryActivity,
  RuleProposal,
  ThreadMessage,
} from "@chef/client-runtime/thread-projection";
import type { AgentReference } from "@chef/domain";
import type { Snapshot } from "@chef/protocol";
import { memo, type ReactNode, type Ref, useMemo, useState } from "react";
import { FlatList, StyleSheet } from "react-native";

import type { ThreadState } from "../model/use-thread";
import { Learned } from "./activity-log";
import { AttachmentChips, ResponseEmbeds, SentAttachment } from "./attachments";
import { Loading } from "./feedback";
import { GenerativeUi } from "./generative-ui";
import { HeldMessages } from "./held-messages";
import { Markdown } from "./markdown";
import { MentionedText } from "./mentioned-text";
import { ReactionChipView, ReactionsView } from "./reactions-view";
import { ThoughtsSheet, TypingBubble } from "./thoughts";
import { WorktreeSetup } from "./trace";
import {
  BubbleView,
  EmptyTranscriptView,
  MessageView,
  NoTextView,
  TranscriptBlockView,
  TranscriptStatusView,
} from "./transcript-view";

export type TranscriptProps = {
  readonly environmentKey: string;
  readonly snapshot: Snapshot | null;
  readonly missionId: string | null;
  readonly threadId: string;
  readonly thread: ThreadState;
  readonly owner: AgentReference | null;
  readonly active: boolean;
  readonly highlight?: string | null;
  readonly start?: ReactNode;
  readonly empty?: ReactNode;
  readonly onHold: (message: ThreadMessage) => void;
  readonly picked?: ReadonlySet<string>;
  readonly onReact?: (message: ThreadMessage, emoji: string) => void;
  readonly onCelebrated?: (message: ThreadMessage, emoji: string) => void;
  readonly onPrompt: (text: string) => void;
  readonly onOpenChange: (changeId: string) => void;
  readonly renderProposal: (proposal: RuleProposal) => ReactNode;
  readonly listRef?: Ref<FlatList<ChatBubble>>;
  readonly onAway?: (away: boolean) => void;
};

const Message = memo(function Message({
  message,
  live,
  ...props
}: {
  readonly message: ThreadMessage;
  readonly live: boolean;
} & Pick<
  TranscriptProps,
  | "environmentKey"
  | "missionId"
  | "threadId"
  | "snapshot"
  | "onHold"
  | "onReact"
  | "picked"
  | "onCelebrated"
  | "highlight"
>) {
  const { environmentKey, missionId, threadId, snapshot, onHold, onReact } = props;
  const mine = message.role === "user";
  const attachments = message.context?.attachments ?? [];
  const apart = message.context ? unmentionedAttachments(message.context) : [];
  const { author } = message;
  const name = author.type === "bot" || author.type === "person" ? author.name : null;
  const waiting = waitingReactions(snapshot?.heldMessages ?? [], message.messageId);
  const reactions = [...new Set([...message.reactions, ...waiting])];
  const found = Boolean(
    props.highlight && message.text.toLowerCase().includes(props.highlight.toLowerCase()),
  );

  const body = mine ? (
    <MentionedText
      text={message.text}
      mentions={message.context?.mentions ?? []}
      attachments={attachments}
      snapshot={snapshot}
      renderAttachment={(attachment) => (
        <SentAttachment
          inline
          attachment={attachment}
          environmentKey={environmentKey}
          missionId={missionId}
          threadId={threadId}
        />
      )}
    />
  ) : message.text ? (
    <Markdown text={message.text} />
  ) : (
    <NoTextView live={live} />
  );

  return (
    <>
      <MessageView
        mine={mine}
        label={`${name ?? (mine ? "You" : unnamedAgent)}, ${formatFullDate(message.createdAt)}: ${message.text}`}
        wide={message.images.length > 0}
        found={found}
        onHold={() => onHold(message)}
      >
        {apart.length > 0 ? (
          <AttachmentChips
            environmentKey={environmentKey}
            missionId={missionId}
            threadId={threadId}
            attachments={apart}
          />
        ) : null}
        {body}
        {message.images.length > 0 ? (
          <ResponseEmbeds
            environmentKey={environmentKey}
            missionId={missionId}
            threadId={threadId}
            images={message.images}
          />
        ) : null}
      </MessageView>
      {reactions.length > 0 ? (
        <ReactionsView mine={mine}>
          {reactions.map((emoji) => (
            <ReactionChipView
              key={emoji}
              emoji={emoji}
              label={reactionOf(emoji).label}
              waiting={!message.reactions.includes(emoji)}
              picked={props.picked?.has(`${message.messageId}:${emoji}`)}
              onCelebrated={() => props.onCelebrated?.(message, emoji)}
              onPress={onReact ? () => onReact(message, emoji) : undefined}
            />
          ))}
        </ReactionsView>
      ) : null}
    </>
  );
});

function Bubble({
  bubble,
  props,
}: {
  readonly bubble: ChatBubble;
  readonly props: TranscriptProps;
}) {
  switch (bubble.kind) {
    case "message":
      return (
        <Message
          message={bubble.message}
          live={props.active && !bubble.message.complete}
          environmentKey={props.environmentKey}
          missionId={props.missionId}
          threadId={props.threadId}
          snapshot={props.snapshot}
          highlight={props.highlight}
          onHold={props.onHold}
          onReact={props.onReact}
          picked={props.picked}
          onCelebrated={props.onCelebrated}
        />
      );
    case "interface":
      return (
        <BubbleView wide>
          <GenerativeUi entry={bubble.entry} onPrompt={props.onPrompt} />
        </BubbleView>
      );
    case "rule": {
      const { entry } = bubble;

      return (
        <BubbleView wide>
          {entry.kind === "rule-proposal" ? (
            props.renderProposal(entry)
          ) : (
            <Learned entry={entry} onPress={() => props.onOpenChange(entry.changeId)} />
          )}
        </BubbleView>
      );
    }
    case "setup":
      return (
        <BubbleView wide>
          <WorktreeSetup activity={bubble.activity} />
        </BubbleView>
      );
  }
}

const bubbleId = (bubble: ChatBubble) => bubble.id;

const beforeFirst = "first";

function thoughtsAfter(
  bubbles: ReadonlyArray<ChatBubble>,
  unanswered: ReadonlyArray<PrimaryActivity>,
  id: string | null,
): ReadonlyArray<PrimaryActivity> {
  const from = bubbles.findIndex((bubble) => bubble.id === id) + 1;
  const answer = bubbles
    .slice(from)
    .find((bubble) => bubble.kind === "message" && bubble.thoughts.length > 0);

  return answer?.kind === "message" ? answer.thoughts : unanswered;
}

export function Transcript(props: TranscriptProps) {
  const { thread, active, owner, snapshot, listRef, onAway } = props;
  const { entries, status, statusMessage, error, loading, retry } = thread;
  const { bubbles, unanswered } = useMemo(() => chatBubbles(entries), [entries]);
  const newestFirst = useMemo(() => bubbles.toReversed(), [bubbles]);
  const [peek, setPeek] = useState<{ readonly after: string; readonly open: boolean } | null>(null);
  const last = bubbles.at(-1);
  const after = last?.id ?? beforeFirst;
  const answering =
    last?.kind === "message" && last.message.role === "assistant" && !last.message.complete;

  const typing = active && !loading && !answering && thread.approvals.length === 0;

  const trailing = (
    <>
      <TranscriptStatusView
        status={status}
        statusMessage={statusMessage}
        error={error}
        onRetry={retry}
      />
      {typing ? (
        <TypingBubble
          key={after}
          thoughts={unanswered}
          name={owner?.name ?? unnamedAgent}
          statusMessage={statusMessage}
          onPress={() => setPeek({ after, open: true })}
        />
      ) : null}
      <HeldMessages
        messages={(snapshot?.heldMessages ?? []).filter(
          (message) => message.threadId === props.threadId,
        )}
      />
      <ThoughtsSheet
        open={peek?.open ?? false}
        thoughts={peek ? thoughtsAfter(bubbles, unanswered, peek.after) : []}
        onClose={() => setPeek((shown) => shown && { ...shown, open: false })}
      />
    </>
  );

  if (bubbles.length === 0)
    return (
      <EmptyTranscriptView>
        {props.start}
        {loading && !error ? <Loading label="Restoring conversation" /> : null}
        {!loading && !active && !error ? props.empty : null}
        {trailing}
      </EmptyTranscriptView>
    );

  return (
    <FlatList
      ref={listRef}
      inverted
      data={newestFirst}
      keyExtractor={bubbleId}
      style={styles.fill}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      onScroll={({ nativeEvent }) => onAway?.(nativeEvent.contentOffset.y > 240)}
      scrollEventThrottle={100}
      onScrollToIndexFailed={() => undefined}
      ListHeaderComponent={trailing}
      ListFooterComponent={props.start ? <>{props.start}</> : undefined}
      renderItem={({ item }) => (
        <TranscriptBlockView>
          <Bubble bubble={item} props={props} />
        </TranscriptBlockView>
      )}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  content: { paddingVertical: 8 },
});
