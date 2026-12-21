import type { ComponentProps } from "react"
import { cn } from "cn"

import { DotMatrix3Base } from "./dotmatrix-core"
import type { DotAnimationResolver } from "./dotmatrix-core"
import { Dotm3x3_1 } from "./dotm-3x3-1"

type DotMatrixStatusState = "idle" | "busy" | "unread" | "attention"

const restingOpacity: Record<Exclude<DotMatrixStatusState, "busy">, number> = {
  idle: 0.3,
  unread: 1,
  attention: 1,
}

const still =
  (opacity: number): DotAnimationResolver =>
  ({ isActive }) =>
    isActive ? { style: { opacity } } : { className: "dmx-inactive" }

const matrix = { size: 14, dotSize: 3, cellPadding: 2, fit: true } as const

function DotMatrixStatus({
  state,
  label,
  className,
  ...props
}: Omit<ComponentProps<"span">, "children" | "color" | "onMouseEnter" | "onMouseLeave"> & {
  state: DotMatrixStatusState
  label?: string
}) {
  const named = label
    ? { role: "img", "aria-label": label, "aria-live": undefined }
    : { role: undefined, "aria-hidden": true, "aria-label": undefined, "aria-live": undefined }
  const root = {
    ...props,
    ...named,
    "data-slot": "dot-matrix-status",
    "data-state": state,
    color: state === "attention" ? "var(--color-sidebar-primary)" : "currentColor",
    className: cn("size-3.5 shrink-0", className),
  }

  if (state === "busy") return <Dotm3x3_1 {...matrix} {...root} />

  return (
    <DotMatrix3Base
      {...matrix}
      {...root}
      pattern={state === "attention" ? "outline" : "full"}
      phase="idle"
      animationResolver={still(restingOpacity[state])}
    />
  )
}

export { DotMatrixStatus, type DotMatrixStatusState }
