"use client"

import * as React from "react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

type TextareaProps = React.ComponentProps<"textarea"> & {
  size?: SizeVariant
}

function Textarea({ className, size, style, ...props }: TextareaProps) {
  const shape = useShape()
  const sizeClasses = useSize(size)
  const compact = sizeClasses.variant === "compact"

  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex w-full min-w-0 border border-border bg-transparent text-foreground outline-none",
        "field-sizing-content resize-none",
        "transition-[background-color,border-color] duration-80",
        "placeholder:text-muted-foreground",
        "hover:bg-hover",
        "aria-invalid:border-destructive/50",
        "focus:border-foreground/40 aria-invalid:focus:border-foreground/40 focus:hover:bg-transparent",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        compact ? "min-h-[64px] py-1" : "min-h-[76px] py-[7px]",
        compact ? "max-h-[190px]" : "max-h-[216px]",
        shape.variant === "pill" ? shape.mergedBg : shape.input,
        sizeClasses.px,
        sizeClasses.field,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

export { Textarea }
export type { TextareaProps }
