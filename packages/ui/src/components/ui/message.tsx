"use client"

import * as React from "react"
import { motion } from "motion/react"

import { omit } from "../fluid/lib/omit"
import { useSize } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"

const MOTION_OWNED_PROPS = [
  "onDrag",
  "onDragStart",
  "onDragEnd",
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
] as const

function MessageGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-group"
      className={cn("flex min-w-0 flex-col gap-2", className)}
      {...props}
    />
  )
}

function Message({
  className,
  align = "start",
  style,
  ...props
}: React.ComponentProps<"div"> & { align?: "start" | "end" }) {
  const sizeClasses = useSize()
  const [entered, setEntered] = React.useState(false)

  return (
    <motion.div
      data-slot="message"
      data-align={align}
      layout={entered ? "position" : false}
      initial={{ opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring.moderate}
      onAnimationComplete={() => setEntered(true)}
      style={{ transformOrigin: align === "end" ? "bottom right" : "bottom left", ...style }}
      className={cn(
        "group/message relative flex w-full min-w-0 gap-2 data-[align=end]:flex-row-reverse",
        sizeClasses.text,
        className,
      )}
      {...omit(props, MOTION_OWNED_PROPS)}
    />
  )
}

function MessageAvatar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-avatar"
      className={cn(
        "flex w-fit min-w-8 shrink-0 items-center justify-center self-end overflow-hidden rounded-full bg-muted group-has-data-[slot=message-footer]/message:-translate-y-8",
        className,
      )}
      {...props}
    />
  )
}

function MessageContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-content"
      className={cn(
        "flex w-full min-w-0 flex-col gap-1.5 wrap-break-word group-data-[align=end]/message:*:data-slot:self-end",
        className,
      )}
      {...props}
    />
  )
}

function MessageHeader({ className, ...props }: React.ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="message-header"
      className={cn(
        "flex max-w-full min-w-0 items-center text-muted-foreground group-has-data-[variant=ghost]/message:px-0",
        sizeClasses.variant === "compact" ? "px-3" : "px-3.5",
        sizeClasses.type.caption,
        className,
      )}
      {...props}
    />
  )
}

function MessageFooter({ className, ...props }: React.ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="message-footer"
      className={cn(
        "flex max-w-full min-w-0 items-center text-muted-foreground tabular-nums select-none group-has-data-[variant=ghost]/message:px-0 group-data-[align=end]/message:justify-end",
        sizeClasses.variant === "compact" ? "px-3" : "px-3.5",
        sizeClasses.type.caption,
        className,
      )}
      {...props}
    />
  )
}

export { MessageGroup, Message, MessageAvatar, MessageContent, MessageFooter, MessageHeader }
