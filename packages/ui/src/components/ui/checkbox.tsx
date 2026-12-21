"use client"

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { AnimatePresence, motion } from "motion/react"
import { useState } from "react"
import { omit } from "../fluid/lib/omit"
import { useShape } from "../fluid/lib/shape-context"
import { useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

const MOTION_OWNED_PROPS = [
  "style",
  "onDrag",
  "onDragStart",
  "onDragEnd",
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
] as const

function Checkbox({
  className,
  checked,
  defaultChecked = false,
  indeterminate = false,
  onCheckedChange,
  onKeyDown,
  size,
  ...props
}: CheckboxPrimitive.Root.Props & { size?: SizeVariant }) {
  const [uncontrolled, setUncontrolled] = useState(defaultChecked)
  const isChecked = checked ?? uncontrolled
  const glyph = indeterminate ? "dash" : isChecked ? "check" : null
  const compact = useSize(size).variant === "compact"
  const sharp = useShape().variant === "sharp"

  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      checked={checked}
      defaultChecked={defaultChecked}
      indeterminate={indeterminate}
      onCheckedChange={(next, eventDetails) => {
        onCheckedChange?.(next, eventDetails)
        if (eventDetails.isCanceled) return
        if (checked === undefined) setUncontrolled(next)
      }}
      onKeyDown={(event) => {
        const card = event.currentTarget.closest("[data-slot=field-label]")
        if (
          event.key === "Enter" &&
          !event.repeat &&
          card?.querySelector(":scope > [data-slot=field]")
        ) {
          event.preventDefault()
          event.currentTarget.click()
        }
        onKeyDown?.(event)
      }}
      className={cn(
        "peer relative inline-block shrink-0 cursor-pointer border-[1.5px] border-solid border-border bg-transparent p-0 outline-none",
        "[&+input]:absolute! [&+input]:inset-auto!",
        "transition-[border-color] duration-80",
        "after:absolute after:-inset-x-3 after:-inset-y-2",
        "hover:not-data-checked:border-foreground/40 group-hover/field:not-data-checked:border-foreground/40",
        "data-checked:border-transparent data-indeterminate:border-transparent",
        "hover:data-checked:border-foreground/40 group-hover/field:not-data-disabled:data-checked:border-foreground/40",
        "aria-invalid:not-data-checked:border-destructive/50 aria-invalid:data-checked:border-destructive/50",
        "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)] group-has-[:focus-visible]/field-label:ring-0",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50 group-has-disabled/field:opacity-50",
        compact ? "size-3.5" : "size-4",
        sharp ? "rounded-none" : compact ? "rounded-sm" : "rounded-[5px]",
        className,
      )}
      {...props}
    >
      <AnimatePresence initial={false}>
        {glyph && (
          <CheckboxPrimitive.Indicator
            data-slot="checkbox-indicator"
            keepMounted
            render={(indicatorProps) => (
              <motion.svg
                {...omit(indicatorProps, MOTION_OWNED_PROPS)}
                width={compact ? 16 : 18}
                height={compact ? 16 : 18}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-foreground"
                initial={{ opacity: 1 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 1 }}
              >
                <motion.path
                  key={glyph}
                  d={glyph === "dash" ? "M7 12H17" : "M6 12L10 16L18 8"}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1, transition: { duration: 0.08, ease: "easeOut" } }}
                  exit={{ pathLength: 0, transition: { duration: 0.04, ease: "easeIn" } }}
                />
              </motion.svg>
            )}
          />
        )}
      </AnimatePresence>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
