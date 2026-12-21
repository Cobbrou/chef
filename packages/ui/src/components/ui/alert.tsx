import { Children, isValidElement, type ComponentProps, type CSSProperties } from "react"

import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

type AlertVariant = "default" | "destructive" | "info" | "success" | "warning"
type AlertContrast = "low" | "high"
type AlertStatus = Exclude<AlertVariant, "default">

const TONE: Record<AlertVariant, string> = {
  default: "var(--foreground)",
  info: "var(--info)",
  success: "var(--success)",
  warning: "var(--warning)",
  destructive: "var(--destructive)",
}

function fillFor(variant: AlertVariant, contrast: AlertContrast) {
  if (contrast === "low") return "var(--hover)"
  const amount = variant === "default" ? 8 : 12
  return `color-mix(in oklab, var(--alert-tone) ${amount}%, transparent)`
}

function StatusGlyph({ status, size }: { status: AlertStatus; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      data-slot="alert-glyph"
      className="shrink-0"
    >
      {status === "warning" ? (
        <path
          d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="12" cy="12" r="10.5" fill="currentColor" />
      )}
      <g
        className="stroke-background"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {status === "success" ? (
          <path d="m8.5 12.25 2.5 2.5 4.5-5" />
        ) : status === "warning" ? (
          <path d="M12 9.5v3.5M12 17h.01" />
        ) : status === "destructive" ? (
          <path d="M12 7.5v5M12 16.5h.01" />
        ) : (
          <path d="M12 16.5v-5M12 7.5h.01" />
        )}
      </g>
    </svg>
  )
}

function isPart(type: unknown) {
  return type === AlertTitle || type === AlertDescription || type === AlertAction
}

function Alert({
  className,
  variant,
  contrast = "low",
  size,
  style,
  children,
  ...props
}: ComponentProps<"div"> & {
  variant?: AlertVariant | null
  contrast?: AlertContrast
  size?: SizeVariant
}) {
  const tone = variant ?? "default"
  const shape = useShape()
  const compact = useSize(size).variant === "compact"
  const items = Children.toArray(children)
  const hasTitle = items.some((child) => isValidElement(child) && child.type === AlertTitle)
  const hasDescription = items.some(
    (child) => isValidElement(child) && child.type === AlertDescription,
  )
  const hasIcon = items.some((child) => isValidElement(child) && !isPart(child.type))
  const glyphSize = compact ? 16 : 18
  const alertStyle: CSSProperties & Record<`--${string}`, string> = {
    "--alert-tone": TONE[tone],
    "--alert-fill": fillFor(tone, contrast),
    backgroundImage: "linear-gradient(var(--alert-fill), var(--alert-fill))",
    ...style,
  }

  const body = (
    <div
      data-slot="alert"
      data-variant={tone}
      data-contrast={contrast}
      data-described={hasTitle && hasDescription ? "" : undefined}
      role="alert"
      className={cn(
        "group/alert @container/alert relative grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start text-left text-foreground",
        compact ? "p-3" : "p-4",
        "*:[svg]:col-start-1 *:[svg]:row-start-1 *:[svg]:text-(--alert-tone) *:[svg:not([class*='size-'])]:size-4",
        compact ? "*:[svg]:my-px *:[svg]:mr-2.5" : "*:[svg]:my-0.5 *:[svg]:mr-3",
        shape.container,
        className,
      )}
      style={alertStyle}
      {...props}
    >
      {!hasIcon && tone !== "default" && (
        <span
          aria-hidden="true"
          className={cn(
            "col-start-1 row-start-1 flex items-center justify-center text-(--alert-tone)",
            compact ? "mr-2.5 h-[18px]" : "mr-3 h-5",
          )}
        >
          <StatusGlyph status={tone} size={glyphSize} />
        </span>
      )}
      {children}
    </div>
  )

  return size ? <SizeProvider size={size}>{body}</SizeProvider> : body
}

function AlertTitle({ className, style, ...props }: ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="alert-title"
      className={cn(
        sizeClasses.type.subtitle,
        "col-start-2 min-w-0 text-foreground [&_a]:underline [&_a]:underline-offset-3",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function AlertDescription({ className, ...props }: ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="alert-description"
      className={cn(
        sizeClasses.type.body,
        "col-start-2 min-w-0 text-pretty text-foreground/80 group-data-described/alert:mt-0.5 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-2",
        className,
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: ComponentProps<"div">) {
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="alert-action"
      className={cn(
        "col-start-3 row-start-1 flex flex-wrap items-center gap-2 self-center",
        compact ? "-my-[5px] ml-2.5" : "-my-1 ml-3",
        "group-data-described/alert:col-start-2 group-data-described/alert:row-start-auto group-data-described/alert:my-0 group-data-described/alert:ml-0 group-data-described/alert:self-start",
        compact ? "group-data-described/alert:mt-1.5" : "group-data-described/alert:mt-2",
        "@max-sm/alert:col-start-2 @max-sm/alert:row-start-auto @max-sm/alert:my-0 @max-sm/alert:ml-0 @max-sm/alert:self-start",
        compact ? "@max-sm/alert:mt-1.5" : "@max-sm/alert:mt-2",
        className,
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
export type { AlertVariant, AlertContrast }
