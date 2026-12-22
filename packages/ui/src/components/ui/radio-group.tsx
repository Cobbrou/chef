"use client"

import { Radio as RadioPrimitive } from "@base-ui/react/radio"
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group"
import { AnimatePresence, motion } from "motion/react"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"

function RadioGroup({
  className,
  size,
  ...props
}: RadioGroupPrimitive.Props & { size?: SizeVariant }) {
  const group = (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("grid w-full gap-2", className)}
      {...props}
    />
  )
  return size ? <SizeProvider size={size}>{group}</SizeProvider> : group
}

function RadioGroupItem({ className, ...props }: RadioPrimitive.Root.Props) {
  const compact = useSize().variant === "compact"

  return (
    <RadioPrimitive.Root
      data-slot="radio-group-item"
      className={cn(
        "group/radio-group-item peer relative flex aspect-square shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-solid border-border bg-transparent outline-none",
        "transition-[border-color] duration-80",
        "after:absolute after:-inset-x-3 after:-inset-y-2",
        "hover:not-data-checked:border-foreground/40 focus-visible:not-data-checked:border-foreground/40 group-hover/field:not-data-checked:border-foreground/40",
        "data-checked:border-transparent",
        "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)] group-has-[:focus-visible]/field-label:ring-0",
        "aria-invalid:border-destructive/50",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50",
        compact ? "size-3.5" : "size-4",
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-group-indicator"
        keepMounted
        render={(indicatorProps, state) => (
          <span
            {...indicatorProps}
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <AnimatePresence initial={false}>
              {state.checked && (
                <motion.span
                  className="flex items-center justify-center"
                  initial={{ opacity: 0, scale: 0.3 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.3, transition: { duration: 0.04 } }}
                  transition={spring.fast}
                >
                  <span
                    className={cn(
                      "block rounded-full bg-foreground",
                      compact ? "size-[7px]" : "size-2",
                    )}
                  />
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        )}
      />
    </RadioPrimitive.Root>
  )
}

export { RadioGroup, RadioGroupItem }
