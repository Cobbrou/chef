import { Button } from "@chef/ui/components/button";
import { useEffect, useRef, useState, type ReactNode } from "react";

// Adapted from AgentUI's MIT-published Message, MessageScroller and StreamingResponse:
// https://www.agentui.pro/r/message/raw
// https://www.agentui.pro/r/message-scroller/raw
// https://www.agentui.pro/r/streaming-response/raw
// Retain semantic rows, reader-owned live-edge following and streamed content, not demo
// feedback, source citations or custom motion primitives with no Chef runtime consumer.
export function MessageScroller({ children, busy }: { children: ReactNode; busy: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [atEnd, setAtEnd] = useState(true);

  function jumpToEnd() {
    const node = viewport.current;

    if (!node) return;
    following.current = true;
    setAtEnd(true);
    node.scrollTop = node.scrollHeight;
  }

  useEffect(() => {
    const node = content.current;

    if (!node) return;
    jumpToEnd();
    const observer = new ResizeObserver(() => {
      if (following.current) jumpToEnd();
    });

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={viewport}
        role="region"
        aria-label="Conversation transcript"
        tabIndex={0}
        onScroll={() => {
          const node = viewport.current;

          if (!node) return;
          const next = node.scrollHeight - node.scrollTop - node.clientHeight <= 56;
          following.current = next;
          setAtEnd(next);
        }}
        className="h-full overflow-y-auto overscroll-contain px-1 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div
          ref={content}
          role="log"
          aria-label="Messages"
          aria-live="polite"
          aria-relevant="additions text"
          aria-busy={busy}
          className="space-y-6 py-6"
        >
          {children}
        </div>
      </div>
      {!atEnd && (
        <div className="absolute inset-x-0 bottom-2 flex justify-center">
          <Button type="button" variant="secondary" size="sm" onClick={jumpToEnd}>
            Jump to latest
          </Button>
        </div>
      )}
    </div>
  );
}

export function Message({
  from,
  label,
  children,
}: {
  from: "user" | "assistant" | "system";
  label: string;
  children: ReactNode;
}) {
  return (
    <article
      data-slot="message"
      data-from={from}
      aria-label={`${label} message`}
      className={`flex w-full ${from === "user" ? "justify-end" : "justify-start"}`}
    >
      <div
        data-slot="message-content"
        className={`min-w-0 max-w-full space-y-2 ${from === "user" ? "rounded-2xl bg-muted px-4 py-3" : "w-full"}`}
      >
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {children}
      </div>
    </article>
  );
}

export function StreamingResponse({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div
      data-state={streaming ? "streaming" : "complete"}
      aria-busy={streaming}
      className="text-sm leading-6 whitespace-pre-wrap break-words text-foreground"
    >
      {text || (streaming ? "Waiting for the agent…" : "No response text was returned.")}
    </div>
  );
}
