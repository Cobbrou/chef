import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ComponentProps,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from "react"

import { cn } from "../fluid/lib/utils"
import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, typeClass, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { useIcons, type IconComponent } from "../fluid/lib/icon-context"
import { useFluidHover, useRegisterFluidHoverItem } from "../fluid/hooks/use-fluid-hover"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"

type CardOrientation = "card" | "inline"
type CardBorder = "none" | "outlined"
type CardSize = SizeVariant | "sm"

const focusOverlay =
  "absolute inset-0 z-20 rounded-[inherit] outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"

function resolveCardSize(size: CardSize | undefined): SizeVariant | undefined {
  if (size === "sm") return "compact"
  return size
}

function useMergedRef<T>(internal: { current: T | null }, external: Ref<T> | undefined) {
  return useCallback(
    (node: T | null) => {
      internal.current = node
      if (typeof external === "function") external(node)
      else if (external) external.current = node
    },
    [internal, external],
  )
}

function hasDisplayName(node: ReactNode, name: string) {
  if (!isValidElement(node) || typeof node.type === "string") return false
  return "displayName" in node.type && node.type.displayName === name
}

interface CardGroupContextValue {
  registerItem: (index: number, element: HTMLElement | null) => void
  activeIndex: number | null
  selectedIndex: number
  orientation: CardOrientation
  columns: number
  count: number
  separated: boolean
  divided: boolean
  outlined: boolean
  fluidHover: boolean
}

const CardGroupContext = createContext<CardGroupContextValue | null>(null)

interface CardContextValue {
  emphasized: boolean
  orientation: CardOrientation
  clickable: boolean
  hasImage: boolean
  hovers: boolean
}

const CardContext = createContext<CardContextValue>({
  emphasized: false,
  orientation: "card",
  clickable: false,
  hasImage: false,
  hovers: false,
})

type CardGroupProps = Omit<ComponentProps<"div">, "onDrag"> & {
  orientation?: CardOrientation
  columns?: number
  border?: CardBorder
  separated?: boolean
  fluidHover?: boolean
}

function CardGroup({
  orientation = "card",
  columns = 1,
  border = "none",
  separated = false,
  fluidHover = true,
  className,
  children,
  style,
  ref,
  ...props
}: CardGroupProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mergedRef = useMergedRef(containerRef, ref)
  const shape = useShape()
  const hover = useFluidHover(containerRef)
  const { activeIndex, handlers, registerItem } = hover

  const childArray = Children.toArray(children).filter((child) =>
    isValidElement<{ index?: number; selected?: boolean }>(child),
  )
  const count = childArray.length
  const indexed = childArray.map((child, i) =>
    isValidElement<{ index?: number }>(child) ? cloneElement(child, { index: i }) : child,
  )
  const selectedIndex = childArray.findIndex(
    (child) => isValidElement<{ selected?: boolean }>(child) && child.props.selected === true,
  )

  const outlined = border === "outlined"
  const divided = !separated

  const contextValue = useMemo<CardGroupContextValue>(
    () => ({
      registerItem,
      activeIndex,
      selectedIndex,
      orientation,
      columns,
      count,
      separated,
      divided,
      outlined,
      fluidHover,
    }),
    [
      registerItem,
      activeIndex,
      selectedIndex,
      orientation,
      columns,
      count,
      separated,
      divided,
      outlined,
      fluidHover,
    ],
  )

  return (
    <CardGroupContext.Provider value={contextValue}>
      <div
        ref={mergedRef}
        {...props}
        data-slot="card-group"
        data-orientation={orientation}
        className={cn(
          "relative grid",
          outlined && !separated && cn("overflow-hidden border border-border/60", shape.container),
          separated ? "gap-2" : "gap-0",
          className,
        )}
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))`,
          ...style,
        }}
        onMouseEnter={fluidHover ? handlers.onMouseEnter : undefined}
        onMouseMove={fluidHover ? handlers.onMouseMove : undefined}
        onMouseLeave={fluidHover ? handlers.onMouseLeave : undefined}
        onClick={fluidHover ? handlers.onClick : undefined}
      >
        <FluidHoverHighlight
          hover={hover}
          hidden={!fluidHover}
          className={cn("z-0", shape.container)}
        />
        {indexed}
      </div>
    </CardGroupContext.Provider>
  )
}

type CardProps = Omit<ComponentProps<"div">, "onClick"> & {
  onClick?: MouseEventHandler<HTMLElement>
  href?: string
  external?: boolean
  label?: string
  selected?: boolean
  disabled?: boolean
  dismissible?: boolean
  dismissOnHover?: boolean
  onDismiss?: () => void
  dismissLabel?: string
  size?: CardSize
  border?: CardBorder
  index?: number
}

function Card({
  onClick,
  href,
  external,
  label,
  selected = false,
  disabled = false,
  dismissible = false,
  dismissOnHover = true,
  onDismiss,
  dismissLabel = "Dismiss",
  size: sizeProp,
  border,
  index,
  className,
  children,
  ref,
  ...props
}: CardProps) {
  const size = resolveCardSize(sizeProp)
  const internalRef = useRef<HTMLDivElement>(null)
  const mergedRef = useMergedRef(internalRef, ref)
  const shape = useShape()
  const sizeClasses = useSize(size)
  const compact = sizeClasses.variant === "compact"
  const group = useContext(CardGroupContext)
  const icons = useIcons()
  const XIcon = icons.x

  const orientation = group?.orientation ?? "card"
  const columns = group?.columns ?? 1
  const count = group?.count ?? 1
  const separated = group?.separated ?? true
  const divided = group?.divided ?? false
  const outlined = group ? group.outlined : border === "outlined"
  const activeIndex = group?.activeIndex ?? null
  const selectedIndex = group?.selectedIndex ?? -1

  const registerItem = href || onClick ? group?.registerItem : undefined
  useRegisterFluidHoverItem(registerItem, index, internalRef)

  const col = index !== undefined ? index % columns : 0
  const hasBelow = index !== undefined && index + columns < count
  const hasRight = index !== undefined && col < columns - 1 && index + 1 < count
  const self = index ?? -1
  const touchesBelow = (i: number) => i === self || i === self + columns
  const touchesRight = (i: number) => i === self || i === self + 1
  const showBottom =
    divided && hasBelow && !(touchesBelow(activeIndex ?? -1) || touchesBelow(selectedIndex))
  const showRight =
    divided && hasRight && !(touchesRight(activeIndex ?? -1) || touchesRight(selectedIndex))

  const isInline = orientation === "inline"
  const isCardImage = (child: ReactNode) =>
    isValidElement(child) && (child.type === CardImage || hasDisplayName(child, "CardImage"))
  const parts = Children.toArray(children)
  const hasImage = parts.some(isCardImage)
  const inlineImage = isInline && hasImage
  const firstChild = parts[0]
  const leadsWithMedia =
    isInline &&
    isValidElement(firstChild) &&
    (firstChild.type === CardMedia || hasDisplayName(firstChild, "CardMedia"))
  const framed = separated && outlined
  const clickable = !!href || !!onClick
  const emphasized = selected

  const tileShape = !group
    ? cn(shape.container, "overflow-hidden", outlined && "border border-border/60")
    : separated && outlined
      ? cn(shape.container, "overflow-hidden border border-border/60")
      : ""

  const overlay =
    clickable && !disabled ? (
      href ? (
        <a
          href={href}
          onClick={onClick}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
          aria-label={label}
          className={focusOverlay}
        />
      ) : (
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          aria-pressed={selected || undefined}
          className={focusOverlay}
        />
      )
    ) : null

  const hovers = clickable && !disabled && (group ? group.fluidHover : true)
  const cardContext = useMemo<CardContextValue>(
    () => ({ emphasized, orientation, clickable, hasImage, hovers }),
    [emphasized, orientation, clickable, hasImage, hovers],
  )

  let body: ReactNode = children
  if (inlineImage) {
    const image = parts.find(isCardImage)
    const rest = parts.filter((part) => part !== image)
    body = (
      <>
        {image}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col justify-center gap-2",
            compact ? "py-2.5 pr-3" : "py-3.5 pr-4",
          )}
        >
          {rest}
        </div>
      </>
    )
  }

  const card = (
    <CardContext.Provider value={cardContext}>
      <div
        ref={mergedRef}
        data-slot="card"
        data-size={sizeProp ?? "default"}
        data-fluid-hover-index={index}
        data-selected={selected || undefined}
        data-orientation={orientation}
        aria-disabled={disabled || undefined}
        className={cn(
          "group/card relative z-10 min-h-15 min-w-0 text-foreground",
          inlineImage
            ? cn("flex flex-row items-center", compact ? "gap-2.5" : "gap-3")
            : isInline
              ? cn(
                  "flex flex-row items-center",
                  compact ? "gap-2.5" : "gap-3",
                  leadsWithMedia ? (framed ? "pl-[13px]" : "pl-3.5") : compact ? "pl-3" : "pl-4",
                )
              : cn("flex flex-col", compact ? "pb-3" : "pb-4"),
          !group && clickable && !disabled && "transition-colors duration-80 hover:bg-hover",
          dismissible &&
            isInline &&
            (dismissOnHover
              ? "[&:focus-within_[data-slot=card-header]]:pr-10 [&:hover_[data-slot=card-header]]:pr-10"
              : "[&_[data-slot=card-header]]:pr-10"),
          tileShape,
          disabled && "pointer-events-none opacity-50",
          className,
        )}
        {...props}
      >
        {selected && (
          <span
            aria-hidden
            className={cn("pointer-events-none absolute inset-0 -z-10 bg-active", shape.container)}
          />
        )}
        {showBottom && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-px bg-border/60"
          />
        )}
        {showRight && (
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-0 right-0 -z-10 w-px bg-border/60",
              showBottom ? "bottom-px" : "bottom-0",
            )}
          />
        )}
        {overlay}
        {body}
        {dismissible && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel}
            className={cn(
              "absolute top-2 right-2 z-30 flex size-7 cursor-pointer items-center justify-center text-muted-foreground outline-none transition-colors duration-80 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring",
              hasImage ? "bg-card/70 backdrop-blur-sm hover:bg-card" : "hover:bg-hover",
              dismissOnHover &&
                "pointer-events-none opacity-0 transition-opacity duration-80 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 group-hover/card:pointer-events-auto group-hover/card:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100",
              shape.button,
            )}
          >
            <XIcon size={compact ? 13 : 15} strokeWidth={1.5} />
          </button>
        )}
      </div>
    </CardContext.Provider>
  )

  return size ? <SizeProvider size={size}>{card}</SizeProvider> : card
}

function CardHeader({ className, ...props }: ComponentProps<"div">) {
  const { orientation, hasImage } = useContext(CardContext)
  const inlineImage = orientation === "inline" && hasImage
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min items-start gap-1 has-data-[slot=card-action]:grid-cols-[1fr_auto]",
        inlineImage
          ? "min-w-0"
          : orientation === "inline"
            ? cn("min-w-0 flex-1", compact ? "py-2.5" : "py-3.5")
            : compact
              ? "px-3 pt-3"
              : "px-4 pt-4",
        className,
      )}
      {...props}
    />
  )
}

function CardTitle({ className, children, ...props }: ComponentProps<"div">) {
  const { emphasized, orientation } = useContext(CardContext)
  const compact = useSize().variant === "compact"
  const trim = orientation === "inline" ? "[text-box:trim-both_cap_alphabetic]" : ""
  return (
    <div
      data-slot="card-title"
      className={cn(
        "inline-grid grid-cols-[minmax(0,1fr)]",
        typeClass("subtitle", compact ? "compact" : "default"),
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "invisible col-start-1 row-start-1 min-w-0 overflow-x-clip text-ellipsis",
          trim,
        )}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        {children}
      </span>
      <span
        className={cn(
          "col-start-1 row-start-1 min-w-0 overflow-x-clip text-ellipsis text-foreground transition-[font-variation-settings] duration-80",
          trim,
        )}
        style={{ fontVariationSettings: emphasized ? fontWeights.semibold : fontWeights.normal }}
      >
        {children}
      </span>
    </div>
  )
}

function CardDescription({ className, ...props }: ComponentProps<"div">) {
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="card-description"
      className={cn(
        "text-muted-foreground",
        typeClass("subtitle", compact ? "compact" : "default"),
        className,
      )}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "relative z-30 col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className,
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: ComponentProps<"div">) {
  const { orientation } = useContext(CardContext)
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="card-content"
      className={cn(
        orientation === "inline" ? "" : compact ? "px-3 pt-2.5" : "px-4 pt-3",
        className,
      )}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: ComponentProps<"div">) {
  const { orientation, hasImage } = useContext(CardContext)
  const inlineImage = orientation === "inline" && hasImage
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "relative z-30 flex items-center gap-1",
        inlineImage
          ? "flex-wrap"
          : orientation === "inline"
            ? cn("ml-auto shrink-0", compact ? "pr-3" : "pr-4")
            : cn("flex-wrap", compact ? "px-3 pt-2.5" : "px-4 pt-3"),
        className,
      )}
      {...props}
    />
  )
}

type CardLogo = string | [string, string]

interface CardMediaProps {
  logo?: CardLogo
  logoAlt?: string
  icon?: IconComponent
  size?: number
  accent?: boolean
  className?: string
}

function CardMedia({
  logo,
  logoAlt,
  icon: Icon,
  size = 22,
  accent = false,
  className,
}: CardMediaProps) {
  const { orientation, hovers } = useContext(CardContext)
  const tinted = accent && !hovers
  const shape = useShape()
  const compact = useSize().variant === "compact"
  const wrap = cn(orientation === "inline" ? "" : "mb-2", className)

  if (logo) {
    const logos = Array.isArray(logo) ? logo : [logo]
    return (
      <span
        data-slot="card-media"
        className={cn("inline-flex shrink-0 items-center gap-1.5", wrap)}
      >
        {logos.map((src, i) => (
          <span key={src} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden className="h-px w-2 bg-border" />}
            <img
              src={src}
              alt={logoAlt ?? ""}
              width={size}
              height={size}
              className={cn(
                "object-contain outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10",
                shape.bg,
              )}
              style={{ width: size, height: size }}
            />
          </span>
        ))}
      </span>
    )
  }
  if (Icon) {
    return (
      <span
        data-slot="card-media"
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center",
          tinted ? "bg-[color-mix(in_oklab,var(--fluid-accent)_16%,transparent)]" : "bg-hover",
          shape.bg,
          wrap,
        )}
      >
        <Icon
          size={compact ? 16 : 18}
          strokeWidth={1.5}
          className={tinted ? "text-fluid-accent" : "text-muted-foreground"}
        />
      </span>
    )
  }
  return null
}

CardMedia.displayName = "CardMedia"

interface CardImageProps {
  src: string
  alt?: string
  className?: string
}

function CardImage({ src, alt, className }: CardImageProps) {
  const { orientation } = useContext(CardContext)
  return (
    <img
      src={src}
      alt={alt ?? ""}
      data-slot="card-image"
      className={cn(
        "rounded-[2px] object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10",
        orientation === "inline" ? "size-40 shrink-0" : "aspect-video w-full",
        className,
      )}
    />
  )
}

CardImage.displayName = "CardImage"

interface CardFeatureProps {
  icon?: IconComponent
  title: string
  description?: string
}

function CardFeature({ icon: Icon, title, description }: CardFeatureProps) {
  const sizeClasses = useSize()
  const compact = sizeClasses.variant === "compact"
  return (
    <div data-slot="card-feature" className={cn("flex items-start", sizeClasses.gap)}>
      {Icon && (
        <Icon
          size={sizeClasses.icon}
          strokeWidth={1.5}
          className="mt-0.5 shrink-0 text-muted-foreground"
        />
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn("text-foreground [text-box:trim-both_cap_alphabetic]", sizeClasses.text)}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {title}
        </span>
        {description && (
          <span
            className={cn(
              "text-muted-foreground",
              typeClass("caption", compact ? "compact" : "default"),
            )}
          >
            {description}
          </span>
        )}
      </div>
    </div>
  )
}

export {
  Card,
  CardGroup,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent,
  CardFooter,
  CardMedia,
  CardImage,
  CardFeature,
}
export type { CardProps, CardGroupProps, CardLogo, CardBorder, CardOrientation, CardSize }
