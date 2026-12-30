import type { ReactNode } from "react";

export function MessageBubble({
  from,
  wide = false,
  children,
}: {
  from: "user" | "assistant" | "system";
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

// SAFETY: an embedded message sits inside a folded conversation between agents; it keeps the bubble but stays out of the thread's message navigation, whose entries must not come and go as folds open.
export function Message({
  from,
  label,
  author,
  context,
  reactions,
  actions,
  embedded = false,
  thinking,
  children,
}: {
  from: "user" | "assistant" | "system";
  label: string;
  embedded?: boolean;
  author?: {
    readonly name: string;
    readonly heading?: ReactNode;
    readonly avatar: ReactNode;
    readonly continued?: boolean;
  };
  context?: ReactNode;
  reactions?: ReactNode;
  actions?: ReactNode;
  thinking?: (answer: ReactNode) => ReactNode;
  children?: ReactNode;
}) {
  const bubble = thinking ? (
    thinking(children)
  ) : (
    <MessageBubble from={from}>
      <div
        data-slot="message-content"
        className={`min-w-0 ${from === "user" ? "" : "flex flex-col gap-2"}`}
      >
        {children}
      </div>
    </MessageBubble>
  );

  const actionRow = actions && (
    <div className="-mt-1 hidden h-0 w-full flex-col has-data-[slot=message-actions]:flex">
      {actions}
    </div>
  );

  const spoken = Boolean(children);

  return (
    <article
      data-slot={embedded ? "embedded-message" : spoken ? "message" : "thinking"}
      data-from={spoken ? from : undefined}
      aria-label={spoken ? `${label} message` : `${label} thinking`}
      className={`group/message flex w-full flex-col gap-1 ${embedded ? "" : "offscreen-entry"} ${from === "user" ? "items-end" : "items-start"}`}
    >
      {context}
      {author ? (
        <div className="flex w-full min-w-0 items-start gap-2.5">
          <span
            aria-hidden="true"
            className={`mt-0.5 shrink-0 ${author.continued ? "invisible" : ""}`}
          >
            {author.avatar}
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            {author.continued ? null : (
              <p
                data-slot="message-author"
                className="text-caption weight-semibold text-muted-foreground"
              >
                {author.heading ?? author.name}
              </p>
            )}
            {bubble}
            {reactions}
            {actionRow}
          </div>
        </div>
      ) : (
        <>
          {bubble}
          {reactions}
          {actionRow}
        </>
      )}
    </article>
  );
}
