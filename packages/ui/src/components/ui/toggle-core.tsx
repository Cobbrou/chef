"use client"

import * as React from "react"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"

import { cn } from "../fluid/lib/utils"
import { useShape } from "../fluid/lib/shape-context"
import { typeClass, useSizeVariant, type SizeVariant } from "../fluid/lib/size-context"

type ToggleVariant = "default" | "outline"

type ToggleSize = "default" | "sm" | "lg" | "compact"

interface ToggleVariantProps {
  variant?: ToggleVariant | null
  size?: ToggleSize | null
}

const sizeMap: Record<ToggleSize, SizeVariant> = {
  default: "default",
  lg: "default",
  sm: "compact",
  compact: "compact",
}

const baseClasses = cn(
  "group/toggle relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap text-muted-foreground outline-none select-none",
  "transition-colors duration-80 hover:text-foreground data-pressed:text-foreground",
  "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
  "disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50",
  "aria-invalid:ring-1 aria-invalid:ring-destructive",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0",
)

const sizeClasses: Record<SizeVariant, string> = {
  default: cn(
    "h-9 min-w-9 gap-1.5 px-3 has-data-[icon=inline-start]:pl-2.5 has-data-[icon=inline-end]:pr-2.5 has-[>[data-slot=toggle-content]>svg:only-child]:px-0 [&_svg:not([class*='size-'])]:size-4",
    typeClass("body", "default"),
  ),
  compact: cn(
    "h-7 min-w-7 gap-1 px-2.5 has-data-[icon=inline-start]:pl-2 has-data-[icon=inline-end]:pr-2 has-[>[data-slot=toggle-content]>svg:only-child]:px-0 [&_svg:not([class*='size-'])]:size-3.5",
    typeClass("body", "compact"),
  ),
}

const surfaceClasses: Record<ToggleVariant, string> = {
  default: cn(
    "shadow-[0_0_0_1px_transparent]",
    "[[data-slot=toggle]:hover>&]:bg-hover [[data-slot=toggle]:hover>&]:shadow-[0_0_0_1px_var(--hover)]",
    "[[data-pressed]>&]:bg-active [[data-pressed]>&]:shadow-[0_0_0_1px_var(--active)]",
    "[[data-slot=toggle]:active>&]:bg-active [[data-slot=toggle]:active>&]:shadow-[0_0_0_0px_var(--active)]",
  ),
  outline: cn(
    "shadow-[0_0_0_1px_var(--border),inset_0_0_0_0px_var(--border)]",
    "[[data-slot=toggle]:hover>&]:bg-hover",
    "[[data-pressed]>&]:bg-active",
    "[[data-slot=toggle]:active>&]:bg-active [[data-slot=toggle]:active>&]:shadow-[0_0_0_0px_var(--border),inset_0_0_0_1px_var(--border)]",
  ),
}

const standaloneFill: Record<ToggleVariant, string> = {
  default: "hover:bg-hover data-pressed:bg-active",
  outline: "shadow-[inset_0_0_0_1px_var(--border)] hover:bg-hover data-pressed:bg-active",
}

function resolveSize(size: ToggleSize | null | undefined, contextSize: SizeVariant) {
  return size ? sizeMap[size] : contextSize
}

function toggleVariants({
  variant,
  size,
  className,
}: ToggleVariantProps & { className?: string } = {}) {
  const resolvedVariant = variant ?? "default"
  return cn(
    baseClasses,
    "rounded-lg",
    sizeClasses[resolveSize(size, "default")],
    standaloneFill[resolvedVariant],
    className,
  )
}

function isTextNode(node: React.ReactNode): node is string | number {
  return typeof node === "string" || typeof node === "number"
}

function WeightedLabel({ text }: { text: string }) {
  return (
    <span className="inline-grid [text-box:trim-both_cap_alphabetic]">
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 [font-variation-settings:'wght'_550]"
      >
        {text}
      </span>
      <span className="col-start-1 row-start-1 transition-[font-variation-settings] duration-80 [font-variation-settings:'wght'_400] group-data-pressed/toggle:[font-variation-settings:'wght'_550]">
        {text}
      </span>
    </span>
  )
}

function renderLabel(children: React.ReactNode): React.ReactNode {
  const parts: React.ReactNode[] = []
  let text = ""
  const flush = () => {
    if (text.trim() !== "") parts.push(<WeightedLabel key={`label-${parts.length}`} text={text} />)
    text = ""
  }
  React.Children.toArray(children).forEach((child) => {
    if (isTextNode(child)) {
      text += String(child)
      return
    }
    flush()
    parts.push(child)
  })
  flush()
  return parts
}

type ToggleCoreProps = TogglePrimitive.Props &
  ToggleVariantProps & {
    grouped?: boolean
  }

function ToggleCore({
  className,
  variant,
  size,
  grouped = false,
  children,
  ...props
}: ToggleCoreProps) {
  const shape = useShape()
  const contextSize = useSizeVariant()
  const resolvedVariant = variant ?? "default"
  const rootClasses = cn(
    baseClasses,
    sizeClasses[resolveSize(size, contextSize)],
    grouped && "z-10 data-fluid-hover-active:text-foreground",
    shape.button,
  )

  return (
    <TogglePrimitive
      data-slot="toggle"
      data-variant={resolvedVariant}
      className={
        typeof className === "function"
          ? (state) => cn(rootClasses, className(state))
          : cn(rootClasses, className)
      }
      {...props}
    >
      {!grouped && (
        <span
          aria-hidden="true"
          data-slot="toggle-surface"
          className={cn(
            "pointer-events-none absolute inset-px rounded-[inherit] transition-[box-shadow,background-color] [transition-duration:180ms,80ms] [transition-timing-function:cubic-bezier(0.23,1,0.32,1),ease] [[data-slot=toggle]:active>&]:[transition-duration:80ms,80ms]",
            surfaceClasses[resolvedVariant],
          )}
        />
      )}
      <span
        data-slot="toggle-content"
        className="relative flex min-w-0 items-center [justify-content:inherit] [gap:inherit]"
      >
        {renderLabel(children)}
      </span>
    </TogglePrimitive>
  )
}

export { ToggleCore, toggleVariants }
export type { ToggleCoreProps, ToggleSize, ToggleVariant, ToggleVariantProps }
