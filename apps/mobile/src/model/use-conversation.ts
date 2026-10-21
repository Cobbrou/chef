import { loadConversation, RequestFailed } from "@chef/client-runtime/connection";
import { buildTranscript, latestRunStatus, mergeEvents } from "@chef/client-runtime/transcript";
import type { ConversationEvent, Thread } from "@chef/domain";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { environments } from "./environments";

export function useConversation(key: string | null, threadId: string) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [events, setEvents] = useState<ReadonlyArray<ConversationEvent>>([]);
  const [error, setError] = useState<string | null>(null);
  const eventsRef = useRef<ReadonlyArray<ConversationEvent>>([]);
  const loading = useRef(false);
  const again = useRef(false);

  const apply = useCallback((next: ReadonlyArray<ConversationEvent>) => {
    eventsRef.current = next;
    setEvents(next);
  }, []);

  const sync = useCallback(async () => {
    const connection = key ? environments.connection(key) : null;

    if (!connection || connection.state !== "connected") return;
    if (loading.current) {
      again.current = true;

      return;
    }

    loading.current = true;

    try {
      const after = mergeEvents(eventsRef.current, []).contiguousThrough;
      const page = await loadConversation(connection, threadId, after);
      setThread(page.thread);
      const merged = mergeEvents(eventsRef.current, page.events);
      apply(merged.events);
      setError(null);
    } catch (cause) {
      setError(cause instanceof RequestFailed ? cause.message : "Couldn't load this thread.");
    } finally {
      loading.current = false;
    }

    if (again.current) {
      again.current = false;
      await sync();
    }
  }, [apply, key, threadId]);

  useEffect(() => {
    if (!key) return;
    void sync();

    const stopEvents = environments.onConversationEvent(key, threadId, (event) => {
      const merged = mergeEvents(eventsRef.current, [event]);
      apply(merged.events);

      if (merged.gap) void sync();
    });

    const stopConnected = environments.onConnected((connectedKey) => {
      if (connectedKey === key) void sync();
    });

    return () => {
      stopEvents();
      stopConnected();
    };
  }, [apply, key, sync, threadId]);

  const transcript = useMemo(() => buildTranscript(events), [events]);
  const status = useMemo(() => latestRunStatus(events), [events]);

  return { thread, transcript, status, error, refresh: sync };
}
