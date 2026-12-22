"use client"

import * as React from "react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { useShape } from "../fluid/lib/shape-context"
import { useSize } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn("m-0 flex min-w-0 flex-col gap-3 border-0 p-0", className)}
      {...props}
    />
  )
}

type FieldLegendProps = React.ComponentProps<"legend"> & {
  variant?: "legend" | "label"
}

function FieldLegend({ className, variant = "legend", style, ...props }: FieldLegendProps) {
  const sizeClasses = useSize()
  return (
    <legend
      data-slot="field-legend"
      data-variant={variant}
      className={cn(
        "mb-1 p-0",
        variant === "legend"
          ? cn(sizeClasses.type.subtitle, "text-foreground")
          : cn(sizeClasses.type.body, "text-muted-foreground"),
        className,
      )}
      style={{
        fontVariationSettings: variant === "legend" ? fontWeights.semibold : fontWeights.normal,
        ...style,
      }}
      {...props}
    />
  )
}

function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-group"
      className={cn(
        "group/field-group @container/field-group flex w-full flex-col gap-3",
        className,
      )}
      {...props}
    />
  )
}

type FieldOrientation = "vertical" | "horizontal" | "responsive"

const orientationClasses: Record<FieldOrientation, string> = {
  vertical: "flex-col gap-1 [&>.sr-only]:w-auto",
  horizontal:
    "flex-row items-center has-[>[data-slot=field-content]]:items-start has-[>[data-slot=field-content]]:[&>[data-slot=checkbox]]:mt-0.5 has-[>[data-slot=field-content]]:[&>[data-slot=radio-group-item]]:mt-0.5",
  responsive:
    "flex-col gap-1 [&>.sr-only]:w-auto @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:has-[>[data-slot=field-content]]:[&>[data-slot=checkbox]]:mt-0.5",
}

const LIBRARY_CONTROL =
  "[data-slot=input], [data-slot=textarea], [data-slot=input-group-control], [data-slot=checkbox], [role=combobox]"
const NATIVE_CONTROL = "input:not([type=hidden]):not([aria-hidden=true]), textarea, select"

function linkDescriptions(root: HTMLElement) {
  const own = (el: Element) => el.closest("[data-slot=field]") === root
  const find = (selector: string) =>
    Array.from(root.querySelectorAll<HTMLElement>(selector)).find(own)
  const control = find(LIBRARY_CONTROL) ?? find(NATIVE_CONTROL)
  if (!control) return
  const ids = Array.from(
    root.querySelectorAll<HTMLElement>("[data-slot=field-description], [data-slot=field-error]"),
  )
    .filter(own)
    .map((el) => el.id)
    .filter(Boolean)
  const linked = (control.dataset.fieldDescribedby ?? "").split(" ")
  const theirs = (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter((id) => id && !linked.includes(id))
  const next = [...new Set([...theirs, ...ids])].join(" ")
  if (next) control.setAttribute("aria-describedby", next)
  else control.removeAttribute("aria-describedby")
  control.dataset.fieldDescribedby = ids.filter((id) => !theirs.includes(id)).join(" ")
}

type FieldProps = React.ComponentProps<"div"> & {
  orientation?: FieldOrientation | null
}

function Field({ className, orientation: orientationProp, ref, ...props }: FieldProps) {
  const orientation = orientationProp ?? "vertical"
  const sizeClasses = useSize()
  const rootRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    if (rootRef.current) linkDescriptions(rootRef.current)
  })

  const named = props["aria-label"] || props["aria-labelledby"]

  return (
    <div
      ref={(node) => {
        rootRef.current = node
        assignRef(ref, node)
      }}
      role={named ? "group" : undefined}
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        "group/field flex w-full",
        orientationClasses[orientation],
        orientation === "horizontal" && sizeClasses.gap,
        orientation === "responsive" &&
          (sizeClasses.variant === "compact" ? "@md/field-group:gap-1" : "@md/field-group:gap-2"),
        className,
      )}
      {...props}
    />
  )
}

function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn("group/field-content flex min-w-0 flex-1 flex-col gap-1", className)}
      {...props}
    />
  )
}

function FieldLabel({ className, style, ...props }: React.ComponentProps<"label">) {
  const sizeClasses = useSize()
  const shape = useShape()
  return (
    <label
      data-slot="field-label"
      className={cn(
        "group/field-label peer/field-label w-fit",
        sizeClasses.type.body,
        "text-muted-foreground group-data-[orientation=horizontal]/field:text-foreground",
        "group-data-[invalid=true]/field:text-destructive",
        "group-data-[disabled=true]/field:opacity-50",
        "has-[>[data-slot=field]]:block has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:border has-[>[data-slot=field]]:border-border",
        {
          pill: "has-[>[data-slot=field]]:rounded-3xl",
          rounded: "has-[>[data-slot=field]]:rounded-xl",
          sharp: "has-[>[data-slot=field]]:rounded-[1px]",
        }[shape.variant],
        sizeClasses.variant === "compact"
          ? "has-[>[data-slot=field]]:p-2.5"
          : "has-[>[data-slot=field]]:p-3",
        "has-[>[data-slot=field]]:transition-[background-color,border-color] has-[>[data-slot=field]]:duration-80 has-[>[data-slot=field]]:hover:bg-hover",
        "has-[>[data-slot=field]]:has-[[data-state=checked]]:border-foreground/40 has-[>[data-slot=field]]:has-[[data-checked]]:border-foreground/40",
        "has-[>[data-slot=field]]:has-focus-visible:ring-1 has-[>[data-slot=field]]:has-focus-visible:ring-ring",
        "has-[>[data-slot=field]]:[&_:focus-visible]:outline-none",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

function FieldTitle({ className, style, ...props }: React.ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="field-title"
      className={cn(
        "flex w-fit items-center gap-2 text-foreground group-data-[disabled=true]/field:opacity-50",
        sizeClasses.type.body,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

function FieldDescription({ className, style, id, ...props }: React.ComponentProps<"p">) {
  const sizeClasses = useSize()
  const autoId = React.useId()
  return (
    <p
      id={id ?? autoId}
      data-slot="field-description"
      className={cn(
        sizeClasses.type.caption,
        "text-left text-pretty text-muted-foreground",
        "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

function FieldSeparator({ children, className, ...props }: React.ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="field-separator"
      data-content={children ? true : undefined}
      className={cn("relative flex h-5 items-center", className)}
      {...props}
    >
      <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-border" />
      {children && (
        <span
          data-slot="field-separator-content"
          className={cn(
            "relative mx-auto bg-background px-2 text-muted-foreground",
            sizeClasses.type.caption,
          )}
          style={{ fontVariationSettings: fontWeights.normal }}
        >
          {children}
        </span>
      )}
    </div>
  )
}

type FieldErrorProps = React.ComponentProps<"div"> & {
  errors?: Array<{ message?: string } | undefined>
}

function FieldError({ className, children, errors, style, id, ...props }: FieldErrorProps) {
  const sizeClasses = useSize()
  const AlertIcon = useIcons()["circle-alert"]
  const autoId = React.useId()
  const compact = sizeClasses.variant === "compact"

  const messages = React.useMemo(
    () => [
      ...new Set(
        (errors ?? [])
          .map((error) => error?.message)
          .filter((message): message is string => !!message),
      ),
    ],
    [errors],
  )

  const hasChildren = children != null && children !== false && children !== ""
  const content = hasChildren ? (
    children
  ) : messages.length > 1 ? (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {messages.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  ) : (
    messages[0]
  )

  if (!content) return null

  return (
    <div
      id={id ?? autoId}
      role="alert"
      data-slot="field-error"
      className={cn(
        "flex items-start text-destructive",
        sizeClasses.gap,
        sizeClasses.type.caption,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    >
      <span aria-hidden className="mt-px flex shrink-0">
        <AlertIcon size={compact ? 12 : 14} strokeWidth={1.75} />
      </span>
      <div className="min-w-0">{content}</div>
    </div>
  )
}

export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
}
export type { FieldProps, FieldOrientation, FieldLegendProps, FieldErrorProps }
