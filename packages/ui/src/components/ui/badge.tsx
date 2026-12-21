import { Children, type ReactNode } from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva } from "class-variance-authority"

import { cn } from "../fluid/lib/utils"
import { useShape } from "../fluid/lib/shape-context"
import { useSizeVariant } from "../fluid/lib/size-context"

const badgeColors = {
  accent: "var(--fluid-accent)",
  gray: "#a3a3a3",
  red: "#ef4444",
  orange: "#f97316",
  amber: "#f59e0b",
  yellow: "#eab308",
  lime: "#84cc16",
  green: "#22c55e",
  emerald: "#10b981",
  teal: "#14b8a6",
  cyan: "#06b6d4",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  purple: "#a855f7",
  fuchsia: "#d946ef",
  pink: "#ec4899",
  rose: "#f43f5e",
} as const

type BadgeColor = keyof typeof badgeColors

type FluidBadgeVariant = "solid" | "dot" | "ghost" | "link"

const colorVars: Record<BadgeColor, string> = {
  accent: "[--badge-color:var(--fluid-accent)]",
  gray: "[--badge-color:var(--muted-foreground)]",
  red: "[--badge-color:#ef4444]",
  orange: "[--badge-color:#f97316]",
  amber: "[--badge-color:#f59e0b]",
  yellow: "[--badge-color:#eab308]",
  lime: "[--badge-color:#84cc16]",
  green: "[--badge-color:#22c55e]",
  emerald: "[--badge-color:#10b981]",
  teal: "[--badge-color:#14b8a6]",
  cyan: "[--badge-color:#06b6d4]",
  blue: "[--badge-color:#3b82f6]",
  indigo: "[--badge-color:#6366f1]",
  violet: "[--badge-color:#8b5cf6]",
  purple: "[--badge-color:#a855f7]",
  fuchsia: "[--badge-color:#d946ef]",
  pink: "[--badge-color:#ec4899]",
  rose: "[--badge-color:#f43f5e]",
}

function colorClasses(variant: FluidBadgeVariant, color: BadgeColor) {
  if (variant !== "solid") return colorVars[color]
  if (color === "gray") return cn(colorVars[color], "bg-accent")
  return cn(colorVars[color], "bg-[color-mix(in_srgb,var(--badge-color)_15%,var(--background))]")
}

type BadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost"
  | "link"
  | "solid"
  | "dot"

type BadgeSize = "default" | "compact" | "sm" | "md" | "lg"

const variantMap: Record<
  BadgeVariant,
  { fluid: FluidBadgeVariant; color: BadgeColor; dot: "always" | "colored" | "never" }
> = {
  default: { fluid: "solid", color: "accent", dot: "never" },
  secondary: { fluid: "solid", color: "gray", dot: "never" },
  destructive: { fluid: "solid", color: "red", dot: "never" },
  solid: { fluid: "solid", color: "gray", dot: "never" },
  outline: { fluid: "dot", color: "gray", dot: "colored" },
  dot: { fluid: "dot", color: "gray", dot: "always" },
  ghost: { fluid: "ghost", color: "gray", dot: "colored" },
  link: { fluid: "link", color: "gray", dot: "never" },
}

const sizeAliases: Record<BadgeSize, "default" | "compact"> = {
  default: "default",
  md: "default",
  lg: "default",
  compact: "compact",
  sm: "compact",
}

const badgeStyles = cva(
  "group/badge inline-flex w-fit max-w-full min-w-0 shrink-0 items-center whitespace-nowrap outline-none focus-visible:ring-1 focus-visible:ring-ring aria-invalid:ring-1 aria-invalid:ring-destructive [&>svg]:pointer-events-none [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        solid: "text-foreground",
        dot: "border border-border text-foreground",
        ghost: "",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-6 gap-1.5 px-2.5 text-[length:var(--fs-caption,12px)] leading-[var(--lh-caption,16px)] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&>svg:not([class*='size-'])]:size-3.5",
        compact:
          "h-5 gap-1 px-2 text-[length:var(--fs-caption-compact,11px)] leading-[var(--lh-caption-compact,14px)] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&>svg:not([class*='size-'])]:size-3",
      },
    },
    compoundVariants: [
      {
        variant: "ghost",
        className: "px-0 has-data-[icon=inline-end]:pr-0 has-data-[icon=inline-start]:pl-0",
      },
      {
        variant: "link",
        className: "px-0 has-data-[icon=inline-end]:pr-0 has-data-[icon=inline-start]:pl-0",
      },
    ],
    defaultVariants: {
      variant: "solid",
      size: "default",
    },
  },
)

function badgeVariants({
  variant,
  size,
  className,
}: {
  variant?: BadgeVariant | null
  size?: BadgeSize | null
  className?: string
} = {}) {
  const mapping = variantMap[variant ?? "default"]
  return cn(
    badgeStyles({ variant: mapping.fluid, size: sizeAliases[size ?? "default"] }),
    colorClasses(mapping.fluid, mapping.color),
    "rounded-lg",
    className,
  )
}

function renderLabel(children: ReactNode): ReactNode {
  const parts: ReactNode[] = []
  let text = ""
  const flush = () => {
    if (text.trim() !== "") {
      parts.push(
        <span
          key={`label-${parts.length}`}
          className="min-w-0 overflow-x-clip text-ellipsis [text-box:trim-both_cap_alphabetic]"
        >
          {text}
        </span>,
      )
    }
    text = ""
  }
  Children.toArray(children).forEach((child) => {
    if (typeof child === "string" || typeof child === "number") {
      text += String(child)
      return
    }
    flush()
    parts.push(child)
  })
  flush()
  return parts
}

type BadgeProps = Omit<useRender.ComponentProps<"span">, "color"> & {
  variant?: BadgeVariant | null
  size?: BadgeSize | null
  color?: BadgeColor
}

function Badge({
  className,
  variant = "default",
  size: sizeProp,
  color,
  render,
  children,
  ...props
}: BadgeProps) {
  const shape = useShape()
  const contextSize = useSizeVariant()
  const size = sizeProp ? sizeAliases[sizeProp] : contextSize
  const resolvedVariant = variant ?? "default"
  const mapping = variantMap[resolvedVariant]
  const resolvedColor = color ?? mapping.color
  const showDot = mapping.dot === "always" || (mapping.dot === "colored" && color !== undefined)

  const content = (
    <>
      {showDot && (
        <span
          aria-hidden
          data-slot="badge-dot"
          className={cn(
            "shrink-0 rounded-full bg-(--badge-color)",
            size === "compact" ? "size-1.5" : "size-[7px]",
          )}
        />
      )}
      {renderLabel(children)}
    </>
  )

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(
          badgeStyles({ variant: mapping.fluid, size }),
          colorClasses(mapping.fluid, resolvedColor),
          shape.item,
          className,
        ),
        children: content,
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant: resolvedVariant,
    },
  })
}

export { Badge, badgeVariants, badgeColors }
export type { BadgeProps, BadgeColor, BadgeSize, BadgeVariant }
