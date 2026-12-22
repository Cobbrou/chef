"use client"

import * as React from "react"
import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card"
import { motion } from "motion/react"

import { usePopupShape } from "../fluid/lib/shape-context"
import { spring } from "../fluid/lib/springs"
import { surfaceClasses } from "../fluid/lib/surface-classes"
import { SurfaceProvider, useSurface } from "../fluid/lib/surface-context"
import { cn } from "../fluid/lib/utils"
import { motionSafeProps, usePopupExit, type PopupActions } from "./popup-exit"

const HoverCardExitContext = React.createContext<React.RefObject<PopupActions | null> | null>(null)

function HoverCard({
  open,
  defaultOpen,
  onOpenChange,
  actionsRef,
  ...props
}: PreviewCardPrimitive.Root.Props) {
  const exit = usePopupExit({
    open,
    defaultOpen,
    onOpenChange,
    actionsRef,
    tier: spring.moderate,
  })

  return (
    <HoverCardExitContext.Provider value={exit.actionsRef}>
      <PreviewCardPrimitive.Root
        data-slot="hover-card"
        {...props}
        open={exit.rootOpen}
        onOpenChange={exit.onOpenChange}
        actionsRef={exit.actionsRef}
      />
    </HoverCardExitContext.Provider>
  )
}

function HoverCardTrigger({ ...props }: PreviewCardPrimitive.Trigger.Props) {
  return <PreviewCardPrimitive.Trigger data-slot="hover-card-trigger" {...props} />
}

function HoverCardContent({
  className,
  side = "bottom",
  sideOffset = 6,
  align = "center",
  alignOffset = 4,
  children,
  ...props
}: PreviewCardPrimitive.Popup.Props &
  Pick<PreviewCardPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  const actionsRef = React.useContext(HoverCardExitContext)
  const shape = usePopupShape()
  const level = Math.min(useSurface() + 2, 8)

  return (
    <PreviewCardPrimitive.Portal data-slot="hover-card-portal">
      <PreviewCardPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-[var(--z-popover,60)] outline-none"
      >
        <PreviewCardPrimitive.Popup
          data-slot="hover-card-content"
          className={cn(
            "w-64 origin-(--transform-origin) p-3 text-body text-foreground outline-none data-closed:pointer-events-none",
            surfaceClasses(level, 3),
            shape.container,
            className,
          )}
          {...props}
          render={(popupProps, state) => {
            const rest = motionSafeProps(popupProps)
            const instant = state.instant !== undefined
            return (
              <motion.div
                {...rest}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={state.open ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.96 }}
                transition={
                  instant ? { duration: 0 } : state.open ? spring.moderate : spring.moderate.exit
                }
                onAnimationComplete={() => {
                  if (!state.open) actionsRef?.current?.unmount()
                }}
              />
            )
          }}
        >
          <SurfaceProvider value={level}>{children}</SurfaceProvider>
        </PreviewCardPrimitive.Popup>
      </PreviewCardPrimitive.Positioner>
    </PreviewCardPrimitive.Portal>
  )
}

export { HoverCard, HoverCardTrigger, HoverCardContent }
