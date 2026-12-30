import type { ReactNode } from "react";

export function MessageBubble({
  from,
  wide = false,
  actions,
  children,
}: {
  from: "user" | "assistant";
  wide?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`group/message flex w-full min-w-0 ${from === "user" ? "justify-end" : ""}`}>
      <div
        className={`relative min-w-0 ${wide ? "w-full" : "w-fit"} ${from === "user" ? "max-w-11/12" : "max-w-full"}`}
      >
        <div
          data-slot="message-bubble"
          className={`min-w-0 rounded-container px-3.5 py-2 ${from === "user" ? "bg-primary-tint text-primary-tint-foreground" : "bg-card shadow-surface-1"}`}
        >
          {children}
        </div>
        {actions && (
          <div
            className={`pointer-events-none absolute -top-5 bottom-0 flex w-max min-w-full items-start justify-end px-2 ${from === "user" ? "right-0" : "left-0"}`}
          >
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

export function BubbleRow({ from, children }: { from: "user" | "assistant"; children: ReactNode }) {
  return (
    <div
      className={`offscreen-entry flex w-full min-w-0 flex-col ${from === "user" ? "items-end" : "items-start"}`}
    >
      {children}
    </div>
  );
}

export function Message({
  from,
  label,
  reactions,
  actions,
  children,
}: {
  from: "user" | "assistant";
  label: string;
  reactions?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      data-slot="message"
      data-from={from}
      aria-label={`${label} message`}
      className={`offscreen-entry flex w-full flex-col gap-1 ${from === "user" ? "items-end" : "items-start"}`}
    >
      <MessageBubble from={from} actions={actions}>
        <div data-slot="message-content" className="flex min-w-0 flex-col gap-2">
          {children}
        </div>
      </MessageBubble>
      {reactions}
    </article>
  );
}
