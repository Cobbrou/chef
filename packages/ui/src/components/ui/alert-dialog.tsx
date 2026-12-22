"use client"

import * as React from "react"
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog"
import { motion } from "motion/react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { typeClass, useSizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { surfaceClasses } from "../fluid/lib/surface-classes"
import { SurfaceProvider, useSurface } from "../fluid/lib/surface-context"
import { cn } from "../fluid/lib/utils"
import { Button } from "./button"
import { motionSafeProps, usePopupExit } from "./popup-exit"

const ALERT_DIALOG_OFFSET = 4

type AlertDialogActions = AlertDialogPrimitive.Root.Actions

const AlertDialogExitContext =
  React.createContext<React.RefObject<AlertDialogActions | null> | null>(null)

function AlertDialog({
  open: openProp,
  defaultOpen,
  onOpenChange,
  actionsRef: actionsRefProp,
  ...props
}: AlertDialogPrimitive.Root.Props) {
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
    <AlertDialogExitContext.Provider value={actionsRef}>
      <AlertDialogPrimitive.Root
        data-slot="alert-dialog"
        {...props}
        open={rootOpen}
        onOpenChange={handleOpenChange}
        actionsRef={actionsRef}
      />
    </AlertDialogExitContext.Provider>
  )
}

function AlertDialogTrigger({ ...props }: AlertDialogPrimitive.Trigger.Props) {
  return <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />
}

function AlertDialogPortal({ ...props }: AlertDialogPrimitive.Portal.Props) {
  return <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
}

function AlertDialogOverlay({ className, ...props }: AlertDialogPrimitive.Backdrop.Props) {
  return (
    <AlertDialogPrimitive.Backdrop
      data-slot="alert-dialog-overlay"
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

function AlertDialogContent({
  className,
  size = "default",
  children,
  ...props
}: AlertDialogPrimitive.Popup.Props & {
  size?: "default" | "sm"
}) {
  const shape = useShape()
  const level = Math.min(useSurface() + ALERT_DIALOG_OFFSET, 8)
  const compact = useSizeVariant() === "compact"
  const actionsRef = React.useContext(AlertDialogExitContext)

  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Popup
        data-slot="alert-dialog-content"
        data-size={size}
        className={cn(
          "group/alert-dialog-content fixed top-1/2 left-1/2 z-[var(--z-modal,50)] grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 p-6 text-body text-foreground outline-none data-[size=sm]:sm:max-w-xs",
          compact ? "data-[size=default]:sm:max-w-[360px]" : "data-[size=default]:sm:max-w-[400px]",
          surfaceClasses(level),
          shape.container,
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
        <SurfaceProvider value={level}>{children}</SurfaceProvider>
      </AlertDialogPrimitive.Popup>
    </AlertDialogPortal>
  )
}

function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn(
        "grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "mt-2 flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogMedia({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-media"
      className={cn(
        "mb-2 inline-flex size-10 items-center justify-center rounded-lg bg-active text-foreground sm:group-data-[size=default]/alert-dialog-content:row-span-2 *:[svg:not([class*='size-'])]:size-6",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogTitle({
  className,
  style,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  const compact = useSizeVariant() === "compact"
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      style={
        typeof style === "function"
          ? (state) => ({ fontVariationSettings: fontWeights.semibold, ...style(state) })
          : { fontVariationSettings: fontWeights.semibold, ...style }
      }
      className={cn(
        typeClass("title", compact ? "compact" : "default"),
        "text-foreground sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  const compact = useSizeVariant() === "compact"
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn(
        typeClass("body", compact ? "compact" : "default"),
        "text-balance text-muted-foreground md:text-pretty *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

function AlertDialogAction({ className, ...props }: React.ComponentProps<typeof Button>) {
  return <Button data-slot="alert-dialog-action" className={cn(className)} {...props} />
}

function AlertDialogCancel({
  className,
  variant = "outline",
  size = "default",
  ...props
}: AlertDialogPrimitive.Close.Props &
  Pick<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-cancel"
      className={cn(className)}
      render={<Button variant={variant} size={size} />}
      {...props}
    />
  )
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
}
