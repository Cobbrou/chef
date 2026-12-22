import * as React from "react"
import { fontWeights } from "../fluid/lib/font-weight"
import { cn } from "../fluid/lib/utils"

import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

type MessageMentionProps = Omit<React.ComponentProps<"span">, "title" | "children"> & {
  icon?: React.ReactNode
  avatar?: React.ReactNode
  title?: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
}

function MessageMention({
  className,
  icon,
  avatar,
  title,
  description,
  children,
  ...props
}: MessageMentionProps) {
  const hasTooltip = title != null || description != null

  const mention = (
    <span
      data-slot="message-mention"
      tabIndex={hasTooltip ? 0 : undefined}
      className={cn(
        "inline-flex max-w-full items-baseline gap-1 rounded-sm align-baseline font-[550] text-primary outline-none transition-[box-shadow] duration-80 focus-visible:ring-1 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      {avatar != null ? (
        <span
          data-slot="message-mention-avatar"
          aria-hidden="true"
          className="mt-[calc((1lh-1.25em)/2)] inline-flex size-[1.25em] shrink-0 self-start *:size-full"
        >
          {avatar}
        </span>
      ) : icon != null ? (
        <span
          data-slot="message-mention-icon"
          aria-hidden="true"
          className="mt-[calc((1lh-1.0625em)/2)] inline-flex size-[1.0625em] shrink-0 self-start [&_svg]:pointer-events-none [&_svg]:size-full"
        >
          {icon}
        </span>
      ) : null}
      <span data-slot="message-mention-label" className="min-w-0 wrap-anywhere">
        {children}
      </span>
      {description != null ? <span className="sr-only">, {description}</span> : null}
    </span>
  )

  if (!hasTooltip) return mention

  return (
    <Tooltip>
      <TooltipTrigger render={mention} />
      <TooltipContent className="max-w-sm flex-col items-start gap-0.5">
        {title != null ? (
          <span style={{ fontVariationSettings: fontWeights.semibold }}>{title}</span>
        ) : null}
        {description != null ? (
          <span className="wrap-anywhere opacity-80">{description}</span>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}

export { MessageMention, type MessageMentionProps }
