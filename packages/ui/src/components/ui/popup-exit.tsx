"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { omit } from "../fluid/lib/omit"
import { exitFallbackMs, spring } from "../fluid/lib/springs"

type PopupActions = { unmount: () => void; close: () => void }

type SpringTier = (typeof spring)[keyof typeof spring]

function usePopupExit<Actions extends PopupActions, Details extends object>({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  actionsRef: actionsRefProp,
  tier,
  closeDelay,
}: {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean, details: Details) => void
  actionsRef?: RefObject<Actions | null>
  tier: SpringTier
  closeDelay?: (details: Details) => number
}) {
  const ownActionsRef = useRef<Actions | null>(null)
  const actionsRef = actionsRefProp ?? ownActionsRef
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const open = openProp ?? internalOpen
  const [rootOpen, setRootOpen] = useState(open)
  if (open && !rootOpen) setRootOpen(true)

  useLayoutEffect(() => {
    if (open || !rootOpen) return
    if (actionsRef.current) actionsRef.current.close()
    else setRootOpen(false)
  }, [open, rootOpen, actionsRef])

  const openedRef = useRef(open)
  useEffect(() => {
    if (open) {
      openedRef.current = true
      return
    }
    if (!openedRef.current) return
    openedRef.current = false
    const id = setTimeout(() => actionsRef.current?.unmount(), exitFallbackMs(tier))
    return () => clearTimeout(id)
  }, [open, actionsRef, tier])

  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelDelay = useCallback(() => {
    if (delayRef.current === null) return
    clearTimeout(delayRef.current)
    delayRef.current = null
  }, [])
  useEffect(() => cancelDelay, [cancelDelay])

  const isControlled = openProp !== undefined
  const report = (next: boolean, details: Details) => {
    if (!isControlled) setInternalOpen(next)
    onOpenChange?.(next, details)
  }

  const handleOpenChange = (next: boolean, details: Details) => {
    cancelDelay()
    if (!next && "preventUnmountOnClose" in details) {
      if (typeof details.preventUnmountOnClose === "function") details.preventUnmountOnClose()
    }
    const delay = !next && closeDelay ? closeDelay(details) : 0
    if (delay > 0) {
      delayRef.current = setTimeout(() => {
        delayRef.current = null
        report(false, details)
      }, delay)
      return
    }
    if (!next) setRootOpen(false)
    if (next === open) return
    report(next, details)
  }

  return { open, rootOpen: open || rootOpen, actionsRef, onOpenChange: handleOpenChange }
}

type MotionConflict =
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"

const motionConflicts: readonly MotionConflict[] = [
  "onDrag",
  "onDragStart",
  "onDragEnd",
  "onAnimationStart",
  "onAnimationEnd",
  "onAnimationIteration",
]

function motionSafeProps<T extends Partial<Record<MotionConflict, unknown>>>(
  props: T,
): Omit<T, MotionConflict> {
  return omit(props, motionConflicts)
}

export { usePopupExit, motionSafeProps }
export type { PopupActions }
