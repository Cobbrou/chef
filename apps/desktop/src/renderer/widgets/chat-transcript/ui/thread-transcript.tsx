import type { ReactNode } from "react";

export function MessageBubble({
  from,
  wide = false,
  children,
}: {
  from: "user" | "assistant";
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-slot="message-bubble"
      className={`min-w-0 rounded-container px-3.5 py-2 ${wide ? "w-full" : "w-fit"} ${from === "user" ? "max-w-11/12 bg-primary-tint text-primary-tint-foreground" : "max-w-full bg-card shadow-surface-1"}`}
    >
      {children}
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
  thoughts,
  actions,
  children,
}: {
  from: "user" | "assistant";
  label: string;
  thoughts?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const side = from === "user" ? "items-end" : "items-start";

  return (
    <article
      data-slot="message"
      data-from={from}
      aria-label={`${label} message`}
      className={`group/message offscreen-entry flex w-full flex-col gap-1 ${side}`}
    >
      <MessageBubble from={from}>
        <div data-slot="message-content" className="flex min-w-0 flex-col gap-2">
          {children}
        </div>
      </MessageBubble>
      {(thoughts || actions) && (
        <div className="-mt-1 flex h-0 items-start gap-0.5">
          {thoughts}
          <div className="flex flex-col">{actions}</div>
        </div>
      )}
    </article>
  );
}
