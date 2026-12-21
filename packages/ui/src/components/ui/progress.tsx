"use client"

import type { CSSProperties } from "react"
import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { motion, useReducedMotion } from "motion/react"

import { fontWeights } from "../fluid/lib/font-weight"
import { omit } from "../fluid/lib/omit"
import { useSize } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"

function Progress({ className, children, value, ...props }: ProgressPrimitive.Root.Props) {
  return (
    <ProgressPrimitive.Root
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  )
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "relative flex h-1.5 w-full items-center overflow-hidden rounded-full bg-hover rtl:-scale-x-100",
        className,
      )}
      data-slot="progress-track"
      {...props}
    />
  )
}

type MotionConflict =
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"

const motionConflicts: readonly MotionConflict[] = [
  "onDrag",
  "onDragStart",
  "onDragEnd",
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
]

function fractionOf(style: CSSProperties | undefined) {
  const width = style?.width
  if (typeof width !== "string" || !width.endsWith("%")) return null
  const percent = Number.parseFloat(width)
  return Number.isFinite(percent) ? Math.min(1, Math.max(0, percent / 100)) : null
}

function ProgressIndicator({ className, ...props }: ProgressPrimitive.Indicator.Props) {
  const reduceMotion = useReducedMotion() ?? false

  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn("h-full rounded-full bg-foreground", className)}
      {...props}
      render={(indicatorProps, state) => {
        const { style, ...rest } = omit(indicatorProps, motionConflicts)
        const fraction = fractionOf(style)
        const restStyle = omit(style ?? {}, ["width", "insetInlineStart"])

        if (state.status === "indeterminate" || fraction === null) {
          return (
            <motion.div
              {...rest}
              style={{ ...restStyle, width: "40%" }}
              initial={reduceMotion ? false : { x: "-100%" }}
              animate={reduceMotion ? { opacity: 0.4, x: "75%" } : { x: "250%" }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { duration: 1.2, ease: "easeInOut", repeat: Infinity }
              }
            />
          )
        }

        return (
          <motion.div
            {...rest}
            style={{ ...restStyle, width: "100%" }}
            initial={false}
            animate={{ x: `${(fraction - 1) * 100}%` }}
            transition={spring.moderate}
          />
        )
      }}
    />
  )
}

function ProgressLabel({ className, style, ...props }: ProgressPrimitive.Label.Props) {
  const sizeClasses = useSize()
  return (
    <ProgressPrimitive.Label
      className={cn(sizeClasses.type.body, "text-foreground", className)}
      style={
        typeof style === "function"
          ? (state) => ({ fontVariationSettings: fontWeights.semibold, ...style(state) })
          : { fontVariationSettings: fontWeights.semibold, ...style }
      }
      data-slot="progress-label"
      {...props}
    />
  )
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  const sizeClasses = useSize()
  return (
    <ProgressPrimitive.Value
      className={cn(sizeClasses.type.body, "ml-auto text-muted-foreground tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  )
}

export { Progress, ProgressTrack, ProgressIndicator, ProgressLabel, ProgressValue }
