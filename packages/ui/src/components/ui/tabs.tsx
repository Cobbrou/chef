"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import { useCallback, useLayoutEffect, useRef, useState, type Ref } from "react"
import { useFluidHover, type ItemRect } from "../fluid/hooks/use-fluid-hover"
import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"

function Tabs({ className, orientation = "horizontal", ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      orientation={orientation}
      data-orientation={orientation}
      className={cn("group/tabs flex gap-2 data-horizontal:flex-col", className)}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list relative inline-flex w-fit max-w-full items-center gap-0.5 select-none text-muted-foreground group-data-vertical/tabs:flex-col group-data-vertical/tabs:items-stretch",
  {
    variants: {
      variant: {
        default: "",
        line: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

type TabsListVariant = NonNullable<VariantProps<typeof tabsListVariants>["variant"]>

function assignRef<T>(target: Ref<T> | undefined, node: T | null) {
  if (typeof target === "function") target(node)
  else if (target) target.current = node
}

function sameRect(a: ItemRect | undefined, b: ItemRect) {
  return (
    !!a &&
    Math.abs(a.left - b.left) < 1.5 &&
    Math.abs(a.top - b.top) < 1.5 &&
    Math.abs(a.width - b.width) < 1.5
  )
}

function TabsPills({
  variant,
  vertical,
  selected,
  hovered,
  hoveredIndex,
  itemRects,
}: {
  variant: TabsListVariant
  vertical: boolean
  selected: ItemRect | null
  hovered: ItemRect | null
  hoveredIndex: number | null
  itemRects: ItemRect[]
}) {
  const shape = useShape()
  const reduceMotion = useReducedMotion() ?? false
  const selectedIndex = selected ? itemRects.findIndex((rect) => sameRect(rect, selected)) : -1
  const [lastHovered, setLastHovered] = useState(hoveredIndex)
  const [hoverRun, setHoverRun] = useState(0)
  if (lastHovered !== hoveredIndex) {
    setLastHovered(hoveredIndex)
    const crossesSelected =
      lastHovered !== null &&
      hoveredIndex !== null &&
      Math.min(lastHovered, hoveredIndex) < selectedIndex &&
      selectedIndex < Math.max(lastHovered, hoveredIndex)
    if (lastHovered === null || lastHovered === selectedIndex || crossesSelected)
      setHoverRun((run) => run + 1)
  }

  const isLine = variant === "line"
  const hoveringSelected = !isLine && hoveredIndex !== null && hoveredIndex === selectedIndex
  const position = (tier: typeof spring.fast | typeof spring.moderate) =>
    reduceMotion ? { duration: 0 } : { ...tier, opacity: { duration: 0.08 } }

  const selectedTarget = selected
    ? isLine
      ? vertical
        ? {
            left: selected.left + selected.width - 2,
            top: selected.top,
            width: 2,
            height: selected.height,
          }
        : {
            left: selected.left,
            top: selected.top + selected.height - 2,
            width: selected.width,
            height: 2,
          }
      : selected
    : null

  return (
    <>
      <AnimatePresence>
        {hovered && !hoveringSelected && (
          <motion.span
            key={hoverRun}
            data-slot="tabs-hover"
            className={cn(
              "pointer-events-none absolute",
              isLine ? "bg-hover" : "bg-active",
              shape.bg,
            )}
            initial={{ ...hovered, opacity: 0 }}
            animate={{ ...hovered, opacity: isLine ? 1 : 0.4 }}
            exit={{ opacity: 0, transition: spring.fast.exit }}
            transition={position(spring.fast)}
          />
        )}
      </AnimatePresence>
      {selectedTarget && (
        <motion.span
          data-slot="tabs-selected"
          className={cn(
            "pointer-events-none absolute",
            isLine ? "rounded-full bg-foreground" : cn("bg-active", shape.bg),
          )}
          initial={false}
          animate={{ ...selectedTarget, opacity: 1 }}
          transition={position(spring.moderate)}
        />
      )}
    </>
  )
}

function TabsList({
  className,
  variant = "default",
  size,
  children,
  ref,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  ...props
}: TabsPrimitive.List.Props &
  VariantProps<typeof tabsListVariants> & {
    size?: SizeVariant
  }) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const isMouseInside = useRef(false)
  const hover = useFluidHover(listRef, {
    axis: "xy",
    gapClick: false,
    isItemDisabled: (element) => element.hasAttribute("data-disabled"),
  })
  const { registerItem, setActiveIndex } = hover
  const registered = useRef<HTMLElement[]>([])

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const next = Array.from(list.querySelectorAll<HTMLElement>("[data-slot=tabs-trigger]"))
    const previous = registered.current
    for (let i = next.length; i < previous.length; i++) registerItem(i, null)
    next.forEach((element, i) => {
      if (previous[i] !== element) registerItem(i, element)
    })
    registered.current = next
  })

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      listRef.current = node
      assignRef(ref, node)
    },
    [ref],
  )

  const hoveredIndex = hover.isMeasured ? hover.activeIndex : null
  const hovered = hoveredIndex !== null ? (hover.itemRects[hoveredIndex] ?? null) : null
  const resolvedVariant: TabsListVariant = variant ?? "default"

  const list = (
    <TabsPrimitive.List
      ref={setRef}
      data-slot="tabs-list"
      data-variant={resolvedVariant}
      className={cn(tabsListVariants({ variant: resolvedVariant }), className)}
      onMouseEnter={(event) => {
        onMouseEnter?.(event)
        hover.handlers.onMouseEnter()
      }}
      onMouseMove={(event) => {
        onMouseMove?.(event)
        isMouseInside.current = true
        hover.handlers.onMouseMove(event)
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event)
        isMouseInside.current = false
        hover.handlers.onMouseLeave()
      }}
      onFocus={(event) => {
        onFocus?.(event)
        const index = registered.current.findIndex((tab) => tab.contains(event.target))
        if (index !== -1) setActiveIndex(index)
      }}
      onBlur={(event) => {
        onBlur?.(event)
        if (event.relatedTarget instanceof Node && listRef.current?.contains(event.relatedTarget))
          return
        if (!isMouseInside.current) setActiveIndex(null)
      }}
      {...props}
    >
      <TabsPrimitive.Indicator
        data-slot="tabs-indicator"
        className="pointer-events-none absolute inset-0"
        render={(indicatorProps, state) => (
          <span {...indicatorProps}>
            <TabsPills
              variant={resolvedVariant}
              vertical={state.orientation === "vertical"}
              selected={
                state.activeTabPosition && state.activeTabSize
                  ? {
                      left: state.activeTabPosition.left,
                      top: state.activeTabPosition.top,
                      width: state.activeTabSize.width,
                      height: state.activeTabSize.height,
                    }
                  : null
              }
              hovered={hovered}
              hoveredIndex={hoveredIndex}
              itemRects={hover.itemRects}
            />
          </span>
        )}
      />
      {children}
    </TabsPrimitive.List>
  )

  return size ? <SizeProvider size={size}>{list}</SizeProvider> : list
}

function TabsTrigger({ className, style, children, ...props }: TabsPrimitive.Tab.Props) {
  const shape = useShape()
  const sizeClasses = useSize()
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={(state) =>
        cn(
          "relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap bg-transparent text-muted-foreground outline-none transition-[color,font-variation-settings] duration-80 group-data-vertical/tabs:justify-start",
          "data-active:text-foreground data-[fluid-hover-active]:text-foreground",
          "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
          "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
          "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          sizeClasses.control,
          sizeClasses.px,
          sizeClasses.text,
          shape.item,
          typeof className === "function" ? className(state) : className,
        )
      }
      style={(state) => ({
        fontVariationSettings: state.active ? fontWeights.semibold : fontWeights.normal,
        ...(typeof style === "function" ? style(state) : style),
      })}
      {...props}
    >
      <span className="inline-grid">
        <span
          aria-hidden="true"
          className={cn(
            "invisible col-start-1 row-start-1 inline-flex items-center",
            sizeClasses.gap,
          )}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {children}
        </span>
        <span className={cn("col-start-1 row-start-1 inline-flex items-center", sizeClasses.gap)}>
          {children}
        </span>
      </span>
    </TabsPrimitive.Tab>
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  const sizeClasses = useSize()
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={(state) =>
        cn(
          "flex-1 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
          sizeClasses.text,
          typeof className === "function" ? className(state) : className,
        )
      }
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
