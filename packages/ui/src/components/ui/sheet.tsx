"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog"
import { motion, type Transition } from "motion/react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { typeClass, useSizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { surfaceClasses } from "../fluid/lib/surface-classes"
import { SurfaceProvider, useSurface } from "../fluid/lib/surface-context"
import { cn } from "../fluid/lib/utils"
import { Button } from "./button"
import { motionSafeProps, usePopupExit } from "./popup-exit"

const SHEET_OFFSET = 2

type SheetSide = "top" | "right" | "bottom" | "left"

const createSheetHandle = SheetPrimitive.createHandle

type SheetActions = SheetPrimitive.Root.Actions

const SheetExitContext = React.createContext<React.RefObject<SheetActions | null> | null>(null)

const instantTransition: Transition = { duration: 0 }

function Sheet({
  open: openProp,
  defaultOpen,
  onOpenChange,
  actionsRef: actionsRefProp,
  ...props
}: SheetPrimitive.Root.Props) {
  const {
    rootOpen,
    actionsRef,
    onOpenChange: handleOpenChange,
  } = usePopupExit({
    open: openProp,
    defaultOpen,
    onOpenChange,
    actionsRef: actionsRefProp,
    tier: spring.moderate,
  })

  return (
    <SheetExitContext.Provider value={actionsRef}>
      <SheetPrimitive.Root
        data-slot="sheet"
        {...props}
        open={rootOpen}
        onOpenChange={handleOpenChange}
        actionsRef={actionsRef}
      />
    </SheetExitContext.Provider>
  )
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  instant = false,
  ...props
}: SheetPrimitive.Backdrop.Props & { instant?: boolean }) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-[var(--z-overlay,40)] bg-black/40 dark:bg-black/80",
        className,
      )}
      {...props}
      render={(backdropProps, state) => {
        const exiting = state.transitionStatus === "ending"
        return (
          <motion.div
            {...motionSafeProps(backdropProps)}
            initial={{ opacity: 0 }}
            animate={{ opacity: exiting ? 0 : 1 }}
            transition={
              instant ? instantTransition : exiting ? spring.moderate.exit : { duration: 0.16 }
            }
          />
        )
      }}
    />
  )
}

const offscreen: Record<SheetSide, { x: number | string; y: number | string }> = {
  top: { x: 0, y: "-100%" },
  right: { x: "100%", y: 0 },
  bottom: { x: 0, y: "100%" },
  left: { x: "-100%", y: 0 },
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  instant = false,
  closeLabel = "Close",
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: SheetSide
  showCloseButton?: boolean
  instant?: boolean
  closeLabel?: string
}) {
  const icons = useIcons()
  const CloseIcon = icons.x
  const level = Math.min(useSurface() + SHEET_OFFSET, 8)
  const actionsRef = React.useContext(SheetExitContext)
  const hidden = offscreen[side]

  return (
    <SheetPortal>
      <SheetOverlay instant={instant} />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-[var(--z-modal,50)] flex flex-col gap-4 text-body text-foreground outline-none",
          "data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto",
          "data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto",
          "data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:sm:max-w-sm",
          "data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:sm:max-w-sm",
          surfaceClasses(level, 3),
          className,
        )}
        {...props}
        render={(popupProps, state) => {
          const exiting = state.transitionStatus === "ending"
          return (
            <motion.div
              {...motionSafeProps(popupProps)}
              initial={hidden}
              animate={exiting ? hidden : { x: 0, y: 0 }}
              transition={
                instant ? instantTransition : exiting ? spring.moderate.exit : spring.moderate
              }
              onAnimationComplete={() => {
                if (exiting) actionsRef?.current?.unmount()
              }}
            />
          )
        }}
      >
        <SurfaceProvider value={level}>
          {children}
          {showCloseButton && (
            <SheetPrimitive.Close
              data-slot="sheet-close"
              render={<Button variant="ghost" className="absolute top-3 right-3" size="icon-sm" />}
            >
              <CloseIcon />
              <span className="sr-only">{closeLabel}</span>
            </SheetPrimitive.Close>
          )}
        </SurfaceProvider>
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, style, ...props }: SheetPrimitive.Title.Props) {
  const compact = useSizeVariant() === "compact"
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        typeClass("title", compact ? "compact" : "default"),
        "text-foreground",
        className,
      )}
      style={
        typeof style === "function"
          ? (state) => ({ fontVariationSettings: fontWeights.semibold, ...style(state) })
          : { fontVariationSettings: fontWeights.semibold, ...style }
      }
      {...props}
    />
  )
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  const compact = useSizeVariant() === "compact"
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn(
        typeClass("body", compact ? "compact" : "default"),
        "text-muted-foreground",
        className,
      )}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  createSheetHandle,
}
