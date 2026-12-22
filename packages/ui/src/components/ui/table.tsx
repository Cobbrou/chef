"use client"

import { useLayoutEffect, useRef, type ComponentProps, type MouseEvent } from "react"
import { useFluidHover } from "../fluid/hooks/use-fluid-hover"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

const ROW_SELECTOR = ":scope > table > tbody > tr:has(> td):not([data-slot=table-empty])"

function Table({ className, size, ...props }: ComponentProps<"table"> & { size?: SizeVariant }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const shape = useShape()
  const sizeClasses = useSize(size)
  const hover = useFluidHover(containerRef, { followScroll: true, gapClick: false })
  const { registerItem, setActiveIndex } = hover
  const registered = useRef<HTMLElement[]>([])
  const keyboardOwns = useRef(false)
  const lastPointer = useRef<{ x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const next = Array.from(container.querySelectorAll<HTMLElement>(ROW_SELECTOR))
    const previous = registered.current
    for (let i = next.length; i < previous.length; i++) registerItem(i, null)
    next.forEach((element, i) => {
      if (previous[i] !== element) registerItem(i, element)
    })
    registered.current = next
  })

  const fromPointer = (event: MouseEvent) => {
    const last = lastPointer.current
    lastPointer.current = { x: event.clientX, y: event.clientY }
    const moved = !last || last.x !== event.clientX || last.y !== event.clientY
    if (keyboardOwns.current && !moved) return false
    keyboardOwns.current = false
    return true
  }

  const table = (
    <div
      ref={containerRef}
      data-slot="table-container"
      className="group/table relative w-full overflow-x-auto"
      onMouseEnter={(event) => {
        if (fromPointer(event)) hover.handlers.onMouseEnter()
      }}
      onMouseMove={(event) => {
        if (fromPointer(event)) hover.handlers.onMouseMove(event)
      }}
      onMouseLeave={(event) => {
        if (fromPointer(event)) hover.handlers.onMouseLeave()
      }}
      onFocus={(event) => {
        if (!(event.target instanceof Element) || !event.target.matches(":focus-visible")) return
        const index = registered.current.findIndex((row) => row.contains(event.target))
        if (index === -1) return
        keyboardOwns.current = true
        setActiveIndex(index)
      }}
      onBlur={(event) => {
        const container = containerRef.current
        if (!container) return
        if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return
        if (!container.matches(":hover")) setActiveIndex(null)
      }}
    >
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      <table
        data-slot="table"
        className={cn(
          "relative w-full caption-bottom border-separate border-spacing-0",
          sizeClasses.variant === "compact"
            ? "[--table-cell-py:5px]"
            : "[--table-cell-py:--spacing(2)]",
          sizeClasses.text,
          className,
        )}
        {...props}
      />
    </div>
  )

  return size ? <SizeProvider size={size}>{table}</SizeProvider> : table
}

function TableHeader({ className, ...props }: ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn(className)} {...props} />
}

function TableBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn(className)} {...props} />
}

function TableFooter({ className, style, ...props }: ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "text-foreground [&>tr>*]:border-t [&>tr>*]:border-b-0 [&>tr>*]:border-accent/40 [&>tr>*]:text-foreground",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "group/row *:border-b *:border-accent/40 *:transition-[border-color] *:duration-80",
        "data-[fluid-hover-active]:*:border-transparent has-[+[data-fluid-hover-active]]:*:border-transparent",
        "data-[state=selected]:bg-selected",
        className,
      )}
      {...props}
    />
  )
}

function TableHead({ className, style, ...props }: ComponentProps<"th">) {
  const sizeClasses = useSize()
  return (
    <th
      data-slot="table-head"
      className={cn(
        "py-(--table-cell-py) text-left align-middle whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        sizeClasses.variant === "compact" ? "px-2.5" : "px-3",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: ComponentProps<"td">) {
  const sizeClasses = useSize()
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "py-(--table-cell-py) align-middle whitespace-nowrap text-muted-foreground transition-colors duration-80 group-data-[fluid-hover-active]/row:text-foreground group-data-[state=selected]/row:text-foreground [&:has([role=checkbox])]:pr-0",
        sizeClasses.variant === "compact" ? "px-2.5" : "px-3",
        className,
      )}
      {...props}
    />
  )
}

function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  const sizeClasses = useSize()
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-muted-foreground", sizeClasses.text, className)}
      {...props}
    />
  )
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption }
