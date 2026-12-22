"use client"

import * as React from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

import { cn } from "../fluid/lib/utils"
import { spring } from "../fluid/lib/springs"
import { useFluidHover, isOwnEvent, type ItemRect } from "../fluid/hooks/use-fluid-hover"
import { toTarget } from "../fluid/fluid-hover-highlight"

interface FluidStripOptions {
  itemSelector: string
  containerSelector: string
  heldAttributes: readonly string[]
  isHeld: (element: HTMLElement) => boolean
  axis?: "x" | "y" | "xy"
}

interface HeldItem {
  index: number
  rect: ItemRect | undefined
}

function isDisabledItem(element: HTMLElement) {
  return (
    element.matches(":disabled") ||
    element.getAttribute("aria-disabled") === "true" ||
    element.hasAttribute("data-disabled")
  )
}

function sameIndices(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

function useFluidStrip<T extends HTMLElement>({
  itemSelector,
  containerSelector,
  heldAttributes,
  isHeld,
  axis = "x",
}: FluidStripOptions) {
  const containerRef = React.useRef<T | null>(null)
  const [container, setContainer] = React.useState<T | null>(null)
  const setRef = React.useCallback((node: T | null) => {
    containerRef.current = node
    setContainer(node)
  }, [])
  const hover = useFluidHover(containerRef, { axis, isItemDisabled: isDisabledItem })
  const { registerItem } = hover
  const [held, setHeld] = React.useState<readonly number[]>([])

  React.useLayoutEffect(() => {
    if (!container) return
    let items: HTMLElement[] = []
    const sync = () => {
      const next = Array.from(container.querySelectorAll<HTMLElement>(itemSelector)).filter(
        (element) => element.parentElement?.closest(containerSelector) === container,
      )
      const unchanged = next.length === items.length && next.every((el, i) => el === items[i])
      if (!unchanged) {
        items.forEach((element, i) => {
          if (next[i] !== element) registerItem(i, null)
        })
        next.forEach((element, i) => {
          if (items[i] !== element) registerItem(i, element)
        })
        items = next
      }
      const nextHeld = next.flatMap((element, i) => (isHeld(element) ? [i] : []))
      setHeld((prev) => (sameIndices(prev, nextHeld) ? prev : nextHeld))
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [...heldAttributes],
    })
    return () => {
      observer.disconnect()
      items.forEach((_, i) => registerItem(i, null))
    }
  }, [container, registerItem, itemSelector, containerSelector, heldAttributes, isHeld])

  const overHeld = hover.activeIndex !== null && held.includes(hover.activeIndex)
  const [epoch, setEpoch] = React.useState(0)
  const [wasOverHeld, setWasOverHeld] = React.useState(false)
  if (overHeld !== wasOverHeld) {
    setWasOverHeld(overHeld)
    if (overHeld) setEpoch((value) => value + 1)
  }

  const highlightRect =
    !overHeld && hover.isMeasured && hover.activeIndex !== null
      ? (hover.itemRects[hover.activeIndex] ?? null)
      : null

  const heldItems: HeldItem[] = hover.isMeasured
    ? held.map((index) => ({ index, rect: hover.itemRects[index] }))
    : []

  const handlers = {
    onMouseEnter: (event: React.MouseEvent) => {
      if (isOwnEvent(event)) hover.handlers.onMouseEnter()
    },
    onMouseMove: (event: React.MouseEvent) => {
      if (isOwnEvent(event)) hover.handlers.onMouseMove(event)
    },
    onMouseLeave: (event: React.MouseEvent) => {
      if (isOwnEvent(event)) hover.handlers.onMouseLeave()
    },
    onClick: (event: React.MouseEvent) => {
      if (isOwnEvent(event)) hover.handlers.onClick(event)
    },
  }

  return {
    setRef,
    handlers,
    highlightRect,
    session: hover.session * 1000 + epoch,
    heldItems,
  }
}

function composeHandlers<E extends React.SyntheticEvent>(
  own: ((event: E) => void) | undefined,
  strip: (event: E) => void,
) {
  return (event: E) => {
    own?.(event)
    strip(event)
  }
}

function HeldBackgrounds({
  items,
  glide,
  slot,
  className,
}: {
  items: HeldItem[]
  glide: boolean
  slot: string
  className?: string
}) {
  const reduceMotion = useReducedMotion() ?? false
  const transition = reduceMotion
    ? { duration: 0, opacity: { duration: 0.08 } }
    : { ...spring.moderate, opacity: { duration: 0.08 } }
  return (
    <AnimatePresence initial={false}>
      {items.map(({ index, rect }, position) =>
        rect ? (
          <motion.span
            key={glide && position === 0 ? "held" : index}
            aria-hidden="true"
            data-slot={slot}
            className={cn("pointer-events-none absolute top-0 left-0 bg-active", className)}
            initial={{ opacity: 0, ...toTarget(rect) }}
            animate={{ opacity: 1, ...toTarget(rect) }}
            exit={{ opacity: 0, transition: spring.moderate.exit }}
            transition={transition}
          />
        ) : null,
      )}
    </AnimatePresence>
  )
}

export { useFluidStrip, composeHandlers, HeldBackgrounds, isDisabledItem }
export type { HeldItem }
