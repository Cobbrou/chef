import type { ConversationEvent, ConversationStatus } from "@chef/domain";
import { useCallback, useEffect, useMemo, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  complete: boolean;
};

type Approval = Extract<ConversationEvent, { type: "approval-requested" }>;

export function projectConversation(events: ReadonlyArray<ConversationEvent>) {
  const messages: ConversationMessage[] = [];
  const byId = new Map<string, ConversationMessage>();
  const approvals = new Map<string, Approval>();
  let status: ConversationStatus = "preparing";
  let statusMessage: string | null = null;

  for (const event of events) {
    switch (event.type) {
      case "message-start": {
        const message = { id: event.messageId, role: event.role, text: "", complete: false };
        messages.push(message);
        byId.set(message.id, message);

        break;
      }
      case "message-delta": {
        const message = byId.get(event.messageId);

        if (message) message.text += event.text;
        break;
      }
      case "message-end": {
        const message = byId.get(event.messageId);

        if (message) message.complete = true;
        break;
      }
      case "run-status":
        status = event.status;
        statusMessage = event.message;
        if (["completed", "failed", "cancelled", "interrupted"].includes(status)) {
          approvals.clear();

          for (const message of messages) message.complete = true;
        }
        break;
      case "approval-requested":
        approvals.set(event.approvalId, event);
        break;
      case "approval-resolved":
        approvals.delete(event.approvalId);
        break;
    }
  }

  return { messages, approvals: [...approvals.values()], status, statusMessage };
}

export function useConversation(threadId: string) {
  const [events, setEvents] = useState<ReadonlyArray<ConversationEvent>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [generation, setGeneration] = useState(0);
  const retry = useCallback(() => setGeneration((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let reading = false;
    let readAgain = false;
    let cursor = 0;
    const pending = new Map<number, ConversationEvent>();
    const committed: ConversationEvent[] = [];
    setEvents([]);
    setLoading(true);
    setError(undefined);

    function flush() {
      let changed = false;

      while (pending.has(cursor + 1)) {
        cursor++;
        const event = pending.get(cursor);

        if (event) committed.push(event);
        pending.delete(cursor);
        changed = true;
      }

      if (active && changed) setEvents([...committed]);
    }

    async function replay() {
      if (!active) return;
      if (reading) {
        readAgain = true;

        return;
      }

      reading = true;

      try {
        do {
          readAgain = false;
          let watermark: number;

          do {
            const page = await desktop.conversation(threadId, cursor);

            if (!active) return;
            for (const event of page.events)
              if (event.sequence > cursor) pending.set(event.sequence, event);

            watermark = page.watermark;
            const previous = cursor;
            flush();

            if (cursor < watermark && cursor === previous)
              throw new Error(
                "Conversation history is incomplete. Retry to recover it from the local service.",
              );
          } while (cursor < watermark);
        } while (readAgain && active);

        if (active) {
          setLoading(false);
          setError(undefined);
        }
      } catch (failure) {
        if (active) {
          setLoading(false);
          setError(`${userMessage(failure)} Retry to restore the conversation.`);
        }
      } finally {
        reading = false;
      }
    }

    // Subscribe before replay: persisted events emitted during a page read cannot be lost.
    const unsubscribe = desktop.onConversationEvent((event) => {
      if (!active || event.threadId !== threadId || event.sequence <= cursor) return;
      pending.set(event.sequence, event);

      if (!reading) flush();
      if (pending.size > 0) void replay();
    });

    const disconnect = desktop.onConnectionChange((state) => {
      if (state.connected) void replay();
      else if (active)
        setError(
          "Connection lost. The agent may still be running; reconnect to restore its transcript.",
        );
    });

    void replay();

    return () => {
      active = false;
      unsubscribe();
      disconnect();
    };
  }, [threadId, generation]);

  const projection = useMemo(() => projectConversation(events), [events]);

  return { ...projection, loading, error, retry };
}
