"use client"

import * as React from "react"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"

import { cn } from "../fluid/lib/utils"
import { useShape } from "../fluid/lib/shape-context"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { HeldBackgrounds, composeHandlers, useFluidStrip } from "./fluid-strip"
import { ToggleCore, type ToggleVariantProps } from "./toggle-core"

type ToggleGroupOrientation = "horizontal" | "vertical"

const ToggleGroupContext = React.createContext<
  ToggleVariantProps & {
    spacing?: number
    orientation?: ToggleGroupOrientation
  }
>({
  size: undefined,
  variant: "default",
  spacing: 0.5,
  orientation: "horizontal",
})

const ITEM_SELECTOR = "[data-slot=toggle-group-item]"
const GROUP_SELECTOR = "[data-slot=toggle-group]"
const HELD_ATTRIBUTES = ["aria-pressed", "data-pressed"] as const
const isPressed = (element: HTMLElement) => element.getAttribute("aria-pressed") === "true"

function assignRef<T>(target: React.Ref<T> | undefined, node: T | null) {
  if (typeof target === "function") target(node)
  else if (target) target.current = node
}

function ToggleGroup({
  className,
  style,
  variant,
  size,
  spacing = 0.5,
  orientation = "horizontal",
  multiple,
  wrap = false,
  ref,
  children,
  onMouseEnter,
  onMouseMove,
  onMouseLeave,
  onClick,
  ...props
}: ToggleGroupPrimitive.Props &
  ToggleVariantProps & {
    spacing?: number
    orientation?: ToggleGroupOrientation
    wrap?: boolean
  }) {
  const shape = useShape()
  const strip = useFluidStrip<HTMLDivElement>({
    itemSelector: ITEM_SELECTOR,
    containerSelector: GROUP_SELECTOR,
    heldAttributes: HELD_ATTRIBUTES,
    isHeld: isPressed,
    axis: wrap ? "xy" : orientation === "vertical" ? "y" : "x",
  })
  const { setRef: setStripRef } = strip
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      setStripRef(node)
      assignRef(ref, node)
    },
    [ref, setStripRef],
  )
  const outline = variant === "outline"
  const frameRadius =
    shape.variant === "pill"
      ? 9999
      : shape.variant === "sharp"
        ? shape.bgRadius
        : shape.bgRadius + 5
  const ownStyle: React.CSSProperties = {
    gap: `calc(var(--spacing) * ${spacing})`,
    ...(outline ? { borderRadius: frameRadius } : null),
  }
  const context = React.useMemo(
    () => ({ variant, size, spacing, orientation }),
    [variant, size, spacing, orientation],
  )

  return (
    <ToggleGroupPrimitive
      ref={setRef}
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      orientation={orientation}
      data-orientation={orientation}
      multiple={multiple}
      style={
        typeof style === "function"
          ? (state) => ({ ...ownStyle, ...style(state) })
          : { ...ownStyle, ...style }
      }
      className={(state) =>
        cn(
          "group/toggle-group relative flex w-fit flex-row items-center data-vertical:flex-col data-vertical:items-stretch",
          wrap && "max-w-full flex-wrap",
          outline && "border border-border p-1",
          typeof className === "function" ? className(state) : className,
        )
      }
      onMouseEnter={composeHandlers(onMouseEnter, strip.handlers.onMouseEnter)}
      onMouseMove={composeHandlers(onMouseMove, strip.handlers.onMouseMove)}
      onMouseLeave={composeHandlers(onMouseLeave, strip.handlers.onMouseLeave)}
      onClick={composeHandlers(onClick, strip.handlers.onClick)}
      {...props}
    >
      <HeldBackgrounds
        items={strip.heldItems}
        glide={!multiple}
        slot="toggle-group-pressed"
        className={shape.button}
      />
      <FluidHoverHighlight
        rect={strip.highlightRect}
        session={strip.session}
        className={shape.button}
      />
      <ToggleGroupContext.Provider value={context}>{children}</ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  variant = "default",
  size,
  ...props
}: TogglePrimitive.Props & ToggleVariantProps) {
  const context = React.useContext(ToggleGroupContext)

  return (
    <ToggleCore
      data-slot="toggle-group-item"
      data-spacing={context.spacing}
      grouped
      variant={context.variant || variant}
      size={context.size || size}
      {...props}
    />
  )
}

export { ToggleGroup, ToggleGroupItem }
