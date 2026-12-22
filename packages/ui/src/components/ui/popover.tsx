"use client"

import * as React from "react"
import { Popover as PopoverPrimitive } from "@base-ui/react/popover"
import { motion } from "motion/react"

import { fontWeights } from "../fluid/lib/font-weight"
import { usePopupShape } from "../fluid/lib/shape-context"
import { spring } from "../fluid/lib/springs"
import { surfaceClasses } from "../fluid/lib/surface-classes"
import { SurfaceProvider, useSurface } from "../fluid/lib/surface-context"
import { cn } from "../fluid/lib/utils"
import { motionSafeProps, usePopupExit, type PopupActions } from "./popup-exit"

const PopoverExitContext = React.createContext<React.RefObject<PopupActions | null> | null>(null)

function Popover({
  open,
  defaultOpen,
  onOpenChange,
  actionsRef,
  ...props
}: PopoverPrimitive.Root.Props) {
  const exit = usePopupExit({
    open,
    defaultOpen,
    onOpenChange,
    actionsRef,
    tier: spring.moderate,
  })

  return (
    <PopoverExitContext.Provider value={exit.actionsRef}>
      <PopoverPrimitive.Root
        data-slot="popover"
        {...props}
        open={exit.rootOpen}
        onOpenChange={exit.onOpenChange}
        actionsRef={exit.actionsRef}
      />
    </PopoverExitContext.Provider>
  )
}

function PopoverTrigger({ ...props }: PopoverPrimitive.Trigger.Props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  align = "center",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 6,
  anchor,
  children,
  ...props
}: PopoverPrimitive.Popup.Props &
  Pick<
    PopoverPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset" | "anchor"
  >) {
  const actionsRef = React.useContext(PopoverExitContext)
  const shape = usePopupShape()
  const level = Math.min(useSurface() + 2, 8)

  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        anchor={anchor}
        className="isolate z-[var(--z-popover,60)] outline-none"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "flex w-72 origin-(--transform-origin) flex-col gap-3 p-3 text-body text-foreground outline-none data-closed:pointer-events-none",
            surfaceClasses(level, 3),
            shape.container,
            className,
          )}
          {...props}
          render={(popupProps, state) => {
            const rest = motionSafeProps(popupProps)
            return (
              <motion.div
                {...rest}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={state.open ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.96 }}
                transition={state.open ? spring.moderate : spring.moderate.exit}
                onAnimationComplete={() => {
                  if (!state.open) actionsRef?.current?.unmount()
                }}
              />
            )
          }}
        >
          <SurfaceProvider value={level}>{children}</SurfaceProvider>
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  )
}

function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="popover-header"
      className={cn("flex flex-col gap-1 text-body", className)}
      {...props}
    />
  )
}

function PopoverTitle({ className, style, ...props }: PopoverPrimitive.Title.Props) {
  return (
    <PopoverPrimitive.Title
      data-slot="popover-title"
      className={cn("text-body text-foreground", className)}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function PopoverDescription({ className, ...props }: PopoverPrimitive.Description.Props) {
  return (
    <PopoverPrimitive.Description
      data-slot="popover-description"
      className={cn("text-body text-muted-foreground", className)}
      {...props}
    />
  )
}

export { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger }
