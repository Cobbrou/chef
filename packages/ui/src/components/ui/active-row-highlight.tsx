"use client"

import * as React from "react"

import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import type { ItemRect } from "../fluid/hooks/use-fluid-hover"
import { isDisabledRow } from "../fluid/lib/popup"

type ActiveRowHighlightProps = {
  containerRef: React.RefObject<HTMLElement | null>
  rowSelector: string
  activeSelector?: string
  followPointer?: boolean
  className?: string
}

function sameRect(a: ItemRect | null, b: ItemRect | null) {
  if (a === b) return true
  if (!a || !b) return false
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height
}

function offsetRect(element: HTMLElement, container: HTMLElement): ItemRect | null {
  if (element.offsetWidth === 0 && element.offsetHeight === 0) return null
  let top = element.offsetTop
  let left = element.offsetLeft
  let ancestor = element.offsetParent
  while (
    ancestor instanceof HTMLElement &&
    ancestor !== container &&
    container.contains(ancestor)
  ) {
    top += ancestor.offsetTop + ancestor.clientTop
    left += ancestor.offsetLeft + ancestor.clientLeft
    ancestor = ancestor.offsetParent
  }
  if (ancestor !== container) {
    const box = element.getBoundingClientRect()
    const frame = container.getBoundingClientRect()
    top = box.top - frame.top - container.clientTop + container.scrollTop
    left = box.left - frame.left - container.clientLeft + container.scrollLeft
  }
  return { top, left, width: element.offsetWidth, height: element.offsetHeight }
}

function ActiveRowHighlight({
  containerRef,
  rowSelector,
  activeSelector,
  followPointer = true,
  className,
}: ActiveRowHighlightProps) {
  const [state, setState] = React.useState<{ rect: ItemRect | null; session: number }>({
    rect: null,
    session: 0,
  })
  const hoveredRef = React.useRef<HTMLElement | null>(null)
  const frameRef = React.useRef<number | null>(null)

  const measure = React.useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const hovered = hoveredRef.current
    const pointerRow =
      hovered && hovered.isConnected && container.contains(hovered) && !isDisabledRow(hovered)
        ? hovered
        : null
    const activeRow = activeSelector ? container.querySelector<HTMLElement>(activeSelector) : null
    const target = pointerRow ?? activeRow
    const rect = target ? offsetRect(target, container) : null
    setState((current) => {
      if (sameRect(current.rect, rect)) return current
      return { rect, session: current.rect === null ? current.session + 1 : current.session }
    })
  }, [containerRef, activeSelector])

  const schedule = React.useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      measure()
    })
  }, [measure])

  React.useEffect(() => {
    const container = containerRef.current
    if (!container) return
    measure()

    const onPointerMove = (event: PointerEvent) => {
      if (!followPointer || event.pointerType === "touch") return
      const target = event.target instanceof Element ? event.target : null
      const row = target?.closest<HTMLElement>(rowSelector) ?? null
      const next = row && container.contains(row) ? row : null
      if (next === hoveredRef.current) return
      hoveredRef.current = next
      schedule()
    }
    const onPointerLeave = () => {
      if (hoveredRef.current === null) return
      hoveredRef.current = null
      schedule()
    }

    container.addEventListener("pointermove", onPointerMove)
    container.addEventListener("pointerleave", onPointerLeave)
    const mutations = new MutationObserver(schedule)
    mutations.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "data-active",
        "aria-selected",
        "data-selected",
        "aria-disabled",
        "data-disabled",
      ],
    })
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule)
    resize?.observe(container)

    return () => {
      container.removeEventListener("pointermove", onPointerMove)
      container.removeEventListener("pointerleave", onPointerLeave)
      mutations.disconnect()
      resize?.disconnect()
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
  }, [containerRef, rowSelector, followPointer, measure, schedule])

  return <FluidHoverHighlight rect={state.rect} session={state.session} className={className} />
}

export { ActiveRowHighlight }
export type { ActiveRowHighlightProps }
