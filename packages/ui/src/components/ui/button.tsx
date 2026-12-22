import { Children, type ReactNode } from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"

import { cn } from "../fluid/lib/utils"
import { useShape } from "../fluid/lib/shape-context"
import { useSizeVariant, typeClass } from "../fluid/lib/size-context"
import { KeyCaps, ariaKeyShortcuts } from "../fluid/lib/key-cap"
import type { IconComponent } from "../fluid/lib/icon-context"

type ButtonVariant =
  | "default"
  | "primary"
  | "secondary"
  | "outline"
  | "tertiary"
  | "ghost"
  | "destructive"
  | "link"

type ButtonSize =
  | "default"
  | "lg"
  | "sm"
  | "compact"
  | "xs"
  | "icon"
  | "icon-lg"
  | "icon-sm"
  | "icon-compact"
  | "icon-xs"

type FluidVariant = "primary" | "secondary" | "tertiary" | "ghost" | "destructive" | "link"

type CanonicalSize = "default" | "compact" | "xs" | "icon" | "icon-compact" | "icon-xs"

const variantMap: Record<ButtonVariant, FluidVariant> = {
  default: "primary",
  primary: "primary",
  secondary: "secondary",
  outline: "tertiary",
  tertiary: "tertiary",
  ghost: "ghost",
  destructive: "destructive",
  link: "link",
}

const sizeMap: Record<ButtonSize, CanonicalSize> = {
  default: "default",
  lg: "default",
  sm: "compact",
  compact: "compact",
  xs: "xs",
  icon: "icon",
  "icon-lg": "icon",
  "icon-sm": "icon-compact",
  "icon-compact": "icon-compact",
  "icon-xs": "icon-xs",
}

const baseClasses = cn(
  "group/button relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap outline-none select-none",
  "transition-colors duration-80",
  "disabled:pointer-events-none disabled:not-aria-busy:opacity-50 aria-disabled:opacity-50",
  "focus-visible:ring-1 focus-visible:ring-ring",
  "aria-invalid:ring-1 aria-invalid:ring-destructive",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0",
)

const textClasses: Record<FluidVariant, string> = {
  primary: "text-background",
  secondary: "text-foreground",
  tertiary: "text-foreground",
  ghost: "text-muted-foreground hover:text-foreground aria-expanded:text-foreground",
  destructive:
    "[--btn-red:var(--color-red-500,oklch(63.7%_0.237_25.331))] text-[color:light-dark(var(--color-red-700,oklch(50.5%_0.213_27.518)),var(--color-red-400,oklch(70.4%_0.191_22.216)))]",
  link: "text-foreground underline-offset-4 hover:underline",
}

const sizeClasses: Record<CanonicalSize, string> = {
  default: cn(
    "h-9 gap-1.5 px-4 has-data-[icon=inline-start]:pl-3 has-data-[icon=inline-end]:pr-3 [&_svg:not([class*='size-'])]:size-4",
    typeClass("body", "default"),
  ),
  compact: cn(
    "h-7 gap-1 px-3 has-data-[icon=inline-start]:pl-2 has-data-[icon=inline-end]:pr-2 [&_svg:not([class*='size-'])]:size-3.5",
    typeClass("body", "compact"),
  ),
  xs: cn(
    "h-6 gap-1 px-2 has-data-[icon=inline-start]:pl-1.5 has-data-[icon=inline-end]:pr-1.5 [&_svg:not([class*='size-'])]:size-3",
    typeClass("caption", "compact"),
  ),
  icon: "size-9 p-0 [&_svg:not([class*='size-'])]:size-4",
  "icon-compact": "size-7 p-0 [&_svg:not([class*='size-'])]:size-3.5",
  "icon-xs": "size-6 p-0 [&_svg:not([class*='size-'])]:size-3",
}

const iconLeftClasses: Record<CanonicalSize, string> = {
  default: "pl-3",
  compact: "pl-2",
  xs: "pl-1.5",
  icon: "",
  "icon-compact": "",
  "icon-xs": "",
}

const iconRightClasses: Record<CanonicalSize, string> = {
  default: "pr-3",
  compact: "pr-2",
  xs: "pr-1.5",
  icon: "",
  "icon-compact": "",
  "icon-xs": "",
}

const layerClasses: Record<FluidVariant, string> = {
  primary:
    "[--btn-bg:var(--foreground)] group-hover/button:[--btn-bg:color-mix(in_oklab,var(--foreground)_90%,var(--background))] group-active/button:[--btn-bg:color-mix(in_oklab,var(--foreground)_80%,var(--background))] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  secondary:
    "[--btn-bg:var(--tint)] group-hover/button:[--btn-bg:var(--tint-hover)] group-active/button:[--btn-bg:var(--tint)] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  tertiary:
    "bg-transparent shadow-[0_0_0_1px_var(--border),inset_0_0_0_0px_var(--border)] group-hover/button:bg-hover group-active/button:bg-active group-active/button:shadow-[0_0_0_0px_var(--border),inset_0_0_0_1px_var(--border)]",
  ghost:
    "bg-transparent shadow-[0_0_0_1px_transparent] group-hover/button:bg-hover group-hover/button:shadow-[0_0_0_1px_var(--hover)] group-active/button:bg-active group-active/button:shadow-[0_0_0_0px_var(--active)]",
  destructive:
    "[--btn-bg:light-dark(color-mix(in_oklab,var(--btn-red)_15%,transparent),color-mix(in_oklab,var(--btn-red)_20%,transparent))] group-hover/button:[--btn-bg:light-dark(color-mix(in_oklab,var(--btn-red)_25%,transparent),color-mix(in_oklab,var(--btn-red)_30%,transparent))] group-active/button:[--btn-bg:light-dark(color-mix(in_oklab,var(--btn-red)_15%,transparent),color-mix(in_oklab,var(--btn-red)_20%,transparent))] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  link: "",
}

const heldLayerClasses: Record<FluidVariant, string> = {
  primary:
    "[--btn-bg:color-mix(in_oklab,var(--foreground)_80%,var(--background))] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  secondary:
    "[--btn-bg:var(--tint)] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  tertiary:
    "bg-active shadow-[0_0_0_1px_var(--border),inset_0_0_0_0px_var(--border)] group-active/button:shadow-[0_0_0_0px_var(--border),inset_0_0_0_1px_var(--border)]",
  ghost:
    "bg-active shadow-[0_0_0_1px_var(--active)] group-active/button:shadow-[0_0_0_0px_var(--active)]",
  destructive:
    "[--btn-bg:light-dark(color-mix(in_oklab,var(--btn-red)_25%,transparent),color-mix(in_oklab,var(--btn-red)_30%,transparent))] bg-(--btn-bg) shadow-[0_0_0_1px_var(--btn-bg)] group-active/button:shadow-[0_0_0_0px_var(--btn-bg)]",
  link: "",
}

const restingOnly = (classes: string) =>
  classes
    .split(" ")
    .filter((c) => !c.startsWith("group-hover/button:") && !c.startsWith("group-active/button:"))
    .join(" ")

const standalone = (variant: FluidVariant) =>
  layerClasses[variant]
    .split(" ")
    .filter((c) => !c.includes("shadow-"))
    .map((c) =>
      c.replace(/^group-hover\/button:/, "hover:").replace(/^group-active\/button:/, "active:"),
    )
    .concat(variant === "tertiary" ? ["shadow-[inset_0_0_0_1px_var(--border)]"] : [])
    .join(" ")

function resolveVariant(variant: ButtonVariant | null | undefined): FluidVariant {
  return variantMap[variant ?? "default"]
}

function resolveSize(
  size: ButtonSize | null | undefined,
  contextSize: "default" | "compact",
): CanonicalSize {
  if (size) return sizeMap[size]
  return contextSize === "compact" ? "compact" : "default"
}

function buttonVariants({
  variant,
  size,
  className,
}: {
  variant?: ButtonVariant | null
  size?: ButtonSize | null
  className?: string
} = {}) {
  const fluid = resolveVariant(variant)
  return cn(
    baseClasses,
    "rounded-lg",
    textClasses[fluid],
    sizeClasses[resolveSize(size, "default")],
    standalone(fluid),
    "aria-expanded:bg-active",
    className,
  )
}

function isTextNode(node: ReactNode): node is string | number {
  return typeof node === "string" || typeof node === "number"
}

function renderLabel(children: ReactNode): ReactNode {
  const parts: ReactNode[] = []
  let text = ""
  const flush = () => {
    if (text.trim() !== "") {
      parts.push(
        <span key={`label-${parts.length}`} className="[text-box:trim-both_cap_alphabetic]">
          {text}
        </span>,
      )
    }
    text = ""
  }
  Children.toArray(children).forEach((child) => {
    if (isTextNode(child)) {
      text += String(child)
      return
    }
    flush()
    parts.push(child)
  })
  flush()
  return parts
}

function Spinner({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden>
      <g className="origin-center animate-[spinner-turn_1s_cubic-bezier(0.65,0,0.35,1)_infinite] [transform-box:fill-box] motion-reduce:[animation-duration:2s]">
        <circle
          cx="8"
          cy="8"
          r="6.25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          pathLength="100"
          transform="rotate(-90 8 8)"
          className="animate-[spinner-breathe_1s_cubic-bezier(0.65,0,0.35,1)_infinite] motion-reduce:[animation-duration:2s]"
        />
      </g>
    </svg>
  )
}

type ButtonProps = ButtonPrimitive.Props & {
  variant?: ButtonVariant | null
  size?: ButtonSize | null
  loading?: boolean
  leadingIcon?: IconComponent
  trailingIcon?: IconComponent
  shortcut?: string | readonly string[]
  active?: boolean
}

function Button({
  className,
  variant,
  size,
  loading = false,
  leadingIcon: LeadingIcon,
  trailingIcon: TrailingIcon,
  shortcut,
  active = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const shape = useShape()
  const contextSize = useSizeVariant()
  const fluid = resolveVariant(variant)
  const resolvedSize = resolveSize(size, contextSize)
  const isIconOnly =
    resolvedSize === "icon" || resolvedSize === "icon-compact" || resolvedSize === "icon-xs"
  const iconSize = resolvedSize === "default" || resolvedSize === "icon" ? 16 : 14
  const hasShortcut = !isIconOnly && shortcut != null && shortcut.length > 0
  const expanded = props["aria-expanded"]
  const haspopup = props["aria-haspopup"]
  const held =
    active || (!!haspopup && haspopup !== "dialog" && (expanded === true || expanded === "true"))
  const layer = held
    ? heldLayerClasses[fluid]
    : loading
      ? restingOnly(layerClasses[fluid])
      : layerClasses[fluid]

  const shortcutCaps = hasShortcut ? (
    <KeyCaps aria-hidden keys={shortcut} tone={fluid === "primary" ? "inverted" : "default"} />
  ) : null

  const content = (
    <>
      {LeadingIcon && !isIconOnly && <LeadingIcon size={iconSize} strokeWidth={1.5} />}
      {isIconOnly ? children : renderLabel(children)}
      {TrailingIcon && !isIconOnly && <TrailingIcon size={iconSize} strokeWidth={1.5} />}
      {shortcutCaps}
    </>
  )

  const internals = (
    <>
      {fluid !== "link" && (
        <span
          aria-hidden
          data-slot="button-surface"
          className={cn(
            "pointer-events-none absolute inset-px rounded-[inherit] transition-[box-shadow,background-color] [transition-duration:180ms,80ms] [transition-timing-function:cubic-bezier(0.23,1,0.32,1),ease] group-active/button:[transition-duration:80ms,80ms]",
            layer,
          )}
        />
      )}
      <span
        className={cn(
          "relative flex min-w-0 flex-1 items-center [justify-content:inherit] [gap:inherit]",
          fluid !== "link" &&
            "[&_svg]:transition-[stroke-width] [&_svg]:duration-80 group-hover/button:[&_svg]:stroke-2",
        )}
      >
        {loading ? (
          <>
            <span className="flex min-w-0 flex-1 items-center [justify-content:inherit] [gap:inherit] opacity-0">
              {content}
            </span>
            <span className="absolute inset-0 flex items-center justify-center">
              <Spinner size={iconSize} />
            </span>
          </>
        ) : (
          content
        )}
      </span>
    </>
  )

  const rootClasses = cn(
    baseClasses,
    textClasses[fluid],
    sizeClasses[resolvedSize],
    !isIconOnly && LeadingIcon && iconLeftClasses[resolvedSize],
    !isIconOnly && (TrailingIcon || hasShortcut) && iconRightClasses[resolvedSize],
    held && fluid === "ghost" && "text-foreground",
    shape.button,
  )

  return (
    <ButtonPrimitive
      data-slot="button"
      className={
        typeof className === "function"
          ? (state) => cn(rootClasses, className(state))
          : cn(rootClasses, className)
      }
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-keyshortcuts={hasShortcut ? ariaKeyShortcuts(shortcut) : undefined}
      {...props}
    >
      {internals}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
export type { ButtonProps, ButtonSize, ButtonVariant }
