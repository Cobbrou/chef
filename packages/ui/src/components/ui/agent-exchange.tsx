import * as React from "react"
import { cn } from "cn"
import { IconArrowRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRight"
import { IconChevronDownSmall } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronDownSmall"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible"

const panelMotion =
  "h-(--collapsible-panel-height) overflow-hidden motion-safe:transition-[height] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] in-data-instant:transition-none! data-ending-style:h-0 data-starting-style:h-0"

/** Messages agents exchanged with each other, folded into one line that opens in place. */
function AgentExchange({
  className,
  onKeyDownCapture,
  onPointerDownCapture,
  ...props
}: React.ComponentProps<typeof Collapsible>) {
  // SAFETY: like the activity folds, an exchange opened from the keyboard snaps open; the pointer keeps the animation.
  const [instant, setInstant] = React.useState(false)

  return (
    <Collapsible
      data-slot="agent-exchange"
      data-instant={instant || undefined}
      className={cn("w-full min-w-0 text-sm", className)}
      onKeyDownCapture={(event) => {
        setInstant(true)
        onKeyDownCapture?.(event)
      }}
      onPointerDownCapture={(event) => {
        setInstant(false)
        onPointerDownCapture?.(event)
      }}
      {...props}
    />
  )
}

/** The folded line: the avatars of the agents involved, then a summary that names the toggle. */
function AgentExchangeTrigger({
  avatars,
  className,
  children,
  ...props
}: React.ComponentProps<typeof CollapsibleTrigger> & { avatars?: React.ReactNode }) {
  return (
    <CollapsibleTrigger
      data-slot="agent-exchange-trigger"
      className={cn(
        "group/trigger flex min-h-7 max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-md text-left text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
      {...props}
    >
      {avatars != null ? (
        <span
          aria-hidden="true"
          data-slot="agent-exchange-avatars"
          className="flex shrink-0 items-center -space-x-1.5 *:size-4 *:shrink-0 *:rounded-full *:ring-2 *:ring-background"
        >
          {avatars}
        </span>
      ) : null}
      <span data-slot="agent-exchange-summary" className="min-w-0 truncate">
        {children}
      </span>
      <IconChevronDownSmall
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground/70 group-hover/trigger:text-foreground motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] in-data-instant:transition-none! group-data-panel-open/trigger:rotate-180"
      />
    </CollapsibleTrigger>
  )
}

/** The opened exchange: every message in order. */
function AgentExchangeContent({
  className,
  children,
  "aria-label": label,
  ...props
}: React.ComponentProps<typeof CollapsibleContent>) {
  return (
    <CollapsibleContent data-slot="agent-exchange-content" className={cn(panelMotion, className)} {...props}>
      <ol
        aria-label={label}
        className="mt-2 ms-2 min-w-0 space-y-3 border-s border-border ps-3.5"
      >
        {children}
      </ol>
    </CollapsibleContent>
  )
}

/** One message of the exchange, with who sent it, to whom and when. */
function AgentExchangeMessage({
  avatar,
  sender,
  recipient,
  time,
  className,
  children,
  ...props
}: React.ComponentProps<"li"> & {
  avatar?: React.ReactNode
  sender: React.ReactNode
  recipient?: React.ReactNode
  time?: React.ReactNode
}) {
  return (
    <li data-slot="agent-exchange-message" className={cn("min-w-0", className)} {...props}>
      <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
        {avatar != null ? (
          <span aria-hidden="true" className="inline-flex size-4 shrink-0 *:size-full">
            {avatar}
          </span>
        ) : null}
        <span data-slot="agent-exchange-sender" className="min-w-0 font-medium wrap-anywhere text-foreground">
          {sender}
        </span>
        {recipient != null ? (
          <>
            <IconArrowRight aria-hidden="true" className="size-3 shrink-0" />
            <span className="sr-only">to</span>
            <span data-slot="agent-exchange-recipient" className="min-w-0 font-medium wrap-anywhere text-foreground">
              {recipient}
            </span>
          </>
        ) : null}
        {time != null ? (
          <span className="shrink-0 tabular-nums before:me-1.5 before:text-muted-foreground/50 before:content-['·']">
            {time}
          </span>
        ) : null}
      </div>
      {children != null ? (
        <div
          data-slot="agent-exchange-message-content"
          className="mt-1 min-w-0 space-y-2 leading-5 text-foreground/90 wrap-anywhere"
        >
          {children}
        </div>
      ) : null}
    </li>
  )
}

export { AgentExchange, AgentExchangeContent, AgentExchangeMessage, AgentExchangeTrigger }
