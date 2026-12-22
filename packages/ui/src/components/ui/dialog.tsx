"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { motion } from "motion/react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { useShape } from "../fluid/lib/shape-context"
import { typeClass, useSizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { surfaceClasses } from "../fluid/lib/surface-classes"
import { SurfaceProvider, useSurface } from "../fluid/lib/surface-context"
import { cn } from "../fluid/lib/utils"
import { Button } from "./button"
import { motionSafeProps, usePopupExit } from "./popup-exit"

const DIALOG_OFFSET = 4

type DialogActions = DialogPrimitive.Root.Actions

const DialogExitContext = React.createContext<React.RefObject<DialogActions | null> | null>(null)

function Dialog({
  open: openProp,
  defaultOpen,
  onOpenChange,
  actionsRef: actionsRefProp,
  ...props
}: DialogPrimitive.Root.Props) {
  const {
    rootOpen,
    actionsRef,
    onOpenChange: handleOpenChange,
  } = usePopupExit({
    open: openProp,
    defaultOpen,
    onOpenChange,
    actionsRef: actionsRefProp,
    tier: spring.slow,
  })

  return (
    <DialogExitContext.Provider value={actionsRef}>
      <DialogPrimitive.Root
        data-slot="dialog"
        {...props}
        open={rootOpen}
        onOpenChange={handleOpenChange}
        actionsRef={actionsRef}
      />
    </DialogExitContext.Provider>
  )
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-[var(--z-overlay,40)] bg-black/40 dark:bg-black/80",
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
            transition={exiting ? spring.slow.exit : spring.slow}
          />
        )
      }}
    />
  )
}

type DialogContentSize = "sm" | "lg" | "xl"

const contentWidth: Record<DialogContentSize, { default: string; compact: string }> = {
  sm: { default: "sm:max-w-[400px]", compact: "sm:max-w-[360px]" },
  lg: { default: "sm:max-w-[540px]", compact: "sm:max-w-[480px]" },
  xl: { default: "sm:max-w-[880px]", compact: "sm:max-w-[800px]" },
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  size = "sm",
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  size?: DialogContentSize
}) {
  const icons = useIcons()
  const CloseIcon = icons.x
  const shape = useShape()
  const level = Math.min(useSurface() + DIALOG_OFFSET, 8)
  const compact = useSizeVariant() === "compact"
  const actionsRef = React.useContext(DialogExitContext)

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-[var(--z-modal,50)] grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 p-6 text-body text-foreground outline-none",
          surfaceClasses(level),
          shape.container,
          contentWidth[size][compact ? "compact" : "default"],
          className,
        )}
        {...props}
        render={(popupProps, state) => {
          const exiting = state.transitionStatus === "ending"
          return (
            <motion.div
              {...motionSafeProps(popupProps)}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={exiting ? { opacity: 0, scale: 0.97 } : { opacity: 1, scale: 1 }}
              transition={exiting ? spring.slow.exit : spring.slow}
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
            <DialogPrimitive.Close
              data-slot="dialog-close"
              render={<Button variant="ghost" className="absolute top-3 right-3" size="icon-sm" />}
            >
              <CloseIcon />
              <span className="sr-only">Close</span>
            </DialogPrimitive.Close>
          )}
        </SurfaceProvider>
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-1.5", className)} {...props} />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>Close</DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, style, ...props }: DialogPrimitive.Title.Props) {
  const compact = useSizeVariant() === "compact"
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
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

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  const compact = useSizeVariant() === "compact"
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        typeClass("body", compact ? "compact" : "default"),
        "text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
