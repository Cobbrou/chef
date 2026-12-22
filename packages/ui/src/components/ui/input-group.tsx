"use client"

import * as React from "react"

import { fontWeights } from "../fluid/lib/font-weight"
import { nestedRadius, useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"
import { Button } from "./button"
import { Input } from "./input"
import { Textarea } from "./textarea"

type InputGroupProps = React.ComponentProps<"div"> & {
  size?: SizeVariant
}

function InputGroup({ className, size, ...props }: InputGroupProps) {
  const shape = useShape()
  const sizeClasses = useSize(size)

  const group = (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        "group/input-group relative flex w-full min-w-0 items-center border border-border bg-transparent text-foreground outline-none",
        "transition-[background-color,border-color] duration-80",
        shape.input,
        sizeClasses.control,
        "hover:bg-hover",
        "has-[[data-slot=input-group-control][aria-invalid=true]:not(:focus)]:border-destructive/50",
        "has-[[data-slot=input-group-control]:focus]:border-foreground/40 has-[[data-slot=input-group-control]:focus]:hover:bg-transparent",
        "has-[[data-slot=input-group-control]:disabled]:pointer-events-none has-[[data-slot=input-group-control]:disabled]:opacity-50",
        "in-data-[slot=combobox-content]:has-[[data-slot=input-group-control]:focus]:border-border",
        "has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto",
        "has-[>[data-align=block-end]]:[&>input]:py-2 has-[>[data-align=block-start]]:[&>input]:py-2",
        "has-[>[data-align=inline-start]]:[&>input]:pl-2 has-[>[data-align=inline-end]]:[&>input]:pr-2",
        shape.variant === "pill" && "has-[>textarea]:rounded-2xl",
        className,
      )}
      {...props}
    />
  )

  return size ? <SizeProvider size={size}>{group}</SizeProvider> : group
}

type InputGroupAddonAlign = "inline-start" | "inline-end" | "block-start" | "block-end"

function InputGroupAddon({
  className,
  align = "inline-start",
  style,
  ...props
}: React.ComponentProps<"div"> & { align?: InputGroupAddonAlign | null }) {
  const sizeClasses = useSize()
  const compact = sizeClasses.variant === "compact"
  const resolvedAlign = align ?? "inline-start"

  const alignClasses: Record<InputGroupAddonAlign, string> = {
    "inline-start": cn(
      "order-first",
      compact ? "pl-2.5 has-[>button]:pl-px" : "pl-3 has-[>button]:pl-[5px]",
    ),
    "inline-end": cn(
      "order-last",
      compact ? "pr-2.5 has-[>button]:pr-px" : "pr-3 has-[>button]:pr-[5px]",
    ),
    "block-start": cn("order-first w-full justify-start pt-2 [.border-b]:pb-2", sizeClasses.px),
    "block-end": cn("order-last w-full justify-start pb-2 [.border-t]:pt-2", sizeClasses.px),
  }

  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={resolvedAlign}
      className={cn(
        "flex h-auto shrink-0 cursor-text items-center justify-center text-muted-foreground select-none",
        sizeClasses.gap,
        sizeClasses.type.body,
        "[&>svg:not([class*='size-'])]:size-4 [&>svg]:shrink-0",
        alignClasses[resolvedAlign],
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("button")) {
          return
        }
        event.currentTarget.parentElement?.querySelector<HTMLElement>("input, textarea")?.focus()
      }}
      {...props}
    />
  )
}

type InputGroupButtonSize = "xs" | "sm" | "icon-xs" | "icon-sm"

function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  style,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> & {
  size?: InputGroupButtonSize | null
  type?: "button" | "submit" | "reset"
}) {
  const shape = useShape()
  const resolvedSize = size ?? "xs"

  return (
    <Button
      type={type}
      data-size={resolvedSize}
      variant={variant}
      size={resolvedSize}
      className={cn("shadow-none", className)}
      style={{ borderRadius: nestedRadius(shape.bgRadius, 4), ...style }}
      {...props}
    />
  )
}

function InputGroupText({ className, style, ...props }: React.ComponentProps<"span">) {
  const sizeClasses = useSize()
  return (
    <span
      className={cn(
        "flex items-center text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        sizeClasses.gap,
        sizeClasses.type.body,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

function InputGroupInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        "h-auto flex-1 self-stretch rounded-none border-0 bg-transparent hover:bg-transparent focus:hover:bg-transparent",
        className,
      )}
      {...props}
    />
  )
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent py-2 hover:bg-transparent focus:hover:bg-transparent",
        className,
      )}
      {...props}
    />
  )
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
}
export type { InputGroupProps }
