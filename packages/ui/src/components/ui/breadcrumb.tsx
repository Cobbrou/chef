"use client"

import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import {
  Children,
  useCallback,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react"
import { useFluidHover } from "../fluid/hooks/use-fluid-hover"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

const TARGET_ATTR = "data-breadcrumb-target"

function wrapLabels(children: ReactNode): ReactNode {
  return Children.map(children, (child) =>
    typeof child === "string" || typeof child === "number" ? (
      <span data-slot="breadcrumb-label" className="min-w-0 truncate">
        {child}
      </span>
    ) : (
      child
    ),
  )
}

function Breadcrumb({
  className,
  size,
  ref,
  children,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...props
}: ComponentProps<"nav"> & { size?: SizeVariant }) {
  const navRef = useRef<HTMLElement | null>(null)
  const shape = useShape()
  const hover = useFluidHover(navRef, { axis: "xy", gapClick: false, nearest: true })
  const { registerItem } = hover
  const registered = useRef<HTMLElement[]>([])

  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const next = Array.from(nav.querySelectorAll<HTMLElement>(`[${TARGET_ATTR}]`))
    const previous = registered.current
    for (let i = next.length; i < previous.length; i++) registerItem(i, null)
    next.forEach((element, i) => {
      if (previous[i] !== element) registerItem(i, element)
    })
    registered.current = next
  })

  const setRef = useCallback(
    (node: HTMLElement | null) => {
      navRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )

  const nav = (
    <nav
      ref={setRef}
      aria-label="breadcrumb"
      data-slot="breadcrumb"
      className={cn("relative", className)}
      onMouseMove={(event) => {
        onMouseMove?.(event)
        hover.handlers.onMouseMove(event)
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event)
        hover.handlers.onMouseEnter()
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event)
        hover.handlers.onMouseLeave()
      }}
      {...props}
    >
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      {children}
    </nav>
  )
  return size ? <SizeProvider size={size}>{nav}</SizeProvider> : nav
}

function BreadcrumbList({ className, ...props }: ComponentProps<"ol">) {
  const sizeClasses = useSize()
  return (
    <ol
      data-slot="breadcrumb-list"
      className={cn(
        "flex min-w-0 flex-wrap items-center text-muted-foreground",
        sizeClasses.variant === "compact" ? "gap-0.5" : "gap-1",
        sizeClasses.text,
        className,
      )}
      {...props}
    />
  )
}

function BreadcrumbItem({ className, ...props }: ComponentProps<"li">) {
  return (
    <li
      data-slot="breadcrumb-item"
      className={cn(
        "inline-flex min-w-0 shrink-0 items-center has-[[data-slot=breadcrumb-page]]:shrink",
        className,
      )}
      {...props}
    />
  )
}

function useCrumbClasses() {
  const shape = useShape()
  const sizeClasses = useSize()
  const compact = sizeClasses.variant === "compact"
  return cn(
    "relative inline-flex min-w-0 shrink-0 items-center whitespace-nowrap",
    sizeClasses.segmentItem,
    sizeClasses.itemPx,
    compact ? "gap-1" : "gap-1.5",
    compact
      ? "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5"
      : "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    shape.item,
  )
}

function useTargetClasses() {
  const compact = useSize().variant === "compact"
  return cn(
    useCrumbClasses(),
    compact ? "max-w-40" : "max-w-48",
    "cursor-pointer text-muted-foreground outline-none transition-colors duration-80",
    "data-[fluid-hover-active]:text-foreground",
    "[&[aria-haspopup][data-popup-open]]:text-foreground",
    "focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
    "disabled:pointer-events-none disabled:opacity-50",
  )
}

function BreadcrumbLink({ className, render, children, ...props }: useRender.ComponentProps<"a">) {
  const classes = useTargetClasses()
  const ownProps = {
    [TARGET_ATTR]: "",
    className: cn(classes, className),
    style: { fontVariationSettings: fontWeights.normal },
    children: wrapLabels(children),
  }
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(ownProps, props),
    render,
    state: {
      slot: "breadcrumb-link",
    },
  })
}

function BreadcrumbButton({
  className,
  type = "button",
  style,
  children,
  ...props
}: ComponentProps<"button">) {
  const classes = useTargetClasses()
  return (
    <button
      type={type}
      {...{ [TARGET_ATTR]: "" }}
      data-slot="breadcrumb-button"
      className={cn(classes, className)}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    >
      {wrapLabels(children)}
    </button>
  )
}

function BreadcrumbPage({ className, style, children, ...props }: ComponentProps<"span">) {
  const classes = useCrumbClasses()
  return (
    <span
      data-slot="breadcrumb-page"
      role="link"
      aria-disabled="true"
      aria-current="page"
      {...{ [TARGET_ATTR]: "" }}
      className={cn(classes, "shrink cursor-default text-foreground", className)}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    >
      {wrapLabels(children)}
    </span>
  )
}

function BreadcrumbSeparator({ children, className, ...props }: ComponentProps<"li">) {
  const icons = useIcons()
  const sizeClasses = useSize()
  const ChevronRight = icons["chevron-right"]
  return (
    <li
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      className={cn(
        "inline-flex items-center justify-center text-muted-foreground select-none",
        sizeClasses.variant === "compact" ? "[&>svg]:size-3" : "[&>svg]:size-3.5",
        className,
      )}
      {...props}
    >
      {children ?? <ChevronRight size={sizeClasses.icon - 2} />}
    </li>
  )
}

function BreadcrumbEllipsis({ className, ...props }: ComponentProps<"span">) {
  const icons = useIcons()
  const sizeClasses = useSize()
  const More = icons["more-horizontal"]
  return (
    <span
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      aria-hidden="true"
      className={cn(
        "inline-flex items-center justify-center",
        sizeClasses.segmentItem,
        sizeClasses.variant === "compact" ? "w-6" : "w-7",
        className,
      )}
      {...props}
    >
      <More size={sizeClasses.icon} />
      <span className="sr-only">More</span>
    </span>
  )
}

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbButton,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
}
