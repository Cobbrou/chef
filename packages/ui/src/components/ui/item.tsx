"use client"

import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type MouseEvent,
} from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { useFluidHover } from "../fluid/hooks/use-fluid-hover"
import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { useSize } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"
import { Separator } from "./separator"

const ItemGroupContext = createContext(false)

const INTERACTIVE_ITEM =
  ":scope > [data-slot=item]:is(a[href], button:not(:disabled)), :scope > [role=listitem] > [data-slot=item]:is(a[href], button:not(:disabled))"

function ItemGroup({
  className,
  children,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...props
}: ComponentProps<"div">) {
  const shape = useShape()
  const ref = useRef<HTMLDivElement>(null)
  const hover = useFluidHover(ref, { gapClick: false })
  const { registerItem } = hover
  const registeredRef = useRef<HTMLElement[]>([])

  useLayoutEffect(() => {
    const container = ref.current
    if (!container) return
    const next = Array.from(container.querySelectorAll<HTMLElement>(INTERACTIVE_ITEM))
    const previous = registeredRef.current
    if (next.length === previous.length && next.every((element, i) => element === previous[i])) {
      return
    }
    for (let i = next.length; i < previous.length; i++) registerItem(i, null)
    next.forEach((element, i) => {
      if (previous[i] !== element) registerItem(i, element)
    })
    registeredRef.current = next
  })

  return (
    <ItemGroupContext.Provider value={true}>
      <div
        ref={ref}
        role="list"
        data-slot="item-group"
        className={cn(
          "group/item-group relative isolate flex w-full flex-col gap-3 has-data-[size=sm]:gap-2 has-data-[size=xs]:gap-1",
          className,
        )}
        onMouseMove={(event: MouseEvent<HTMLDivElement>) => {
          hover.handlers.onMouseMove(event)
          onMouseMove?.(event)
        }}
        onMouseEnter={(event: MouseEvent<HTMLDivElement>) => {
          hover.handlers.onMouseEnter()
          onMouseEnter?.(event)
        }}
        onMouseLeave={(event: MouseEvent<HTMLDivElement>) => {
          hover.handlers.onMouseLeave()
          onMouseLeave?.(event)
        }}
        {...props}
      >
        <FluidHoverHighlight hover={hover} className={cn("-z-10", shape.item)} />
        {children}
      </div>
    </ItemGroupContext.Provider>
  )
}

function ItemSeparator({ className, ...props }: ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="item-separator"
      orientation="horizontal"
      className={cn("my-2", className)}
      {...props}
    />
  )
}

const itemVariants = cva(
  "group/item flex w-full flex-wrap items-center border text-foreground outline-none transition-colors duration-80 focus-visible:ring-1 focus-visible:ring-ring",
  {
    variants: {
      variant: {
        default: "border-transparent",
        outline: "border-border",
        muted: "border-transparent bg-hover",
      },
      size: {
        default: "gap-3 px-3 py-3",
        sm: "gap-2.5 px-3 py-2",
        xs: "gap-2 px-2 py-1.5 in-data-[slot=dropdown-menu-content]:p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function Item({
  className,
  variant = "default",
  size = "default",
  render,
  ...props
}: useRender.ComponentProps<"div"> & VariantProps<typeof itemVariants>) {
  const shape = useShape()
  const sizeClasses = useSize()
  const grouped = useContext(ItemGroupContext)

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          itemVariants({ variant, size }),
          sizeClasses.type.body,
          shape.item,
          "[a]:cursor-pointer [button]:cursor-pointer",
          !grouped && "[a]:hover:bg-hover [button]:hover:bg-hover",
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: "item",
      variant,
      size,
    },
  })
}

const itemMediaVariants = cva(
  "flex shrink-0 items-center justify-center gap-2 group-has-data-[slot=item-description]/item:translate-y-0.5 group-has-data-[slot=item-description]/item:self-start [&_svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
        image:
          "size-10 overflow-hidden rounded-md group-data-[size=sm]/item:size-8 group-data-[size=xs]/item:size-6 [&_img]:size-full [&_img]:object-cover",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function ItemMedia({
  className,
  variant = "default",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant }), className)}
      {...props}
    />
  )
}

function ItemContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="item-content"
      className={cn(
        "flex flex-1 flex-col gap-0.5 group-data-[size=xs]/item:gap-0 [&+[data-slot=item-content]]:flex-none",
        className,
      )}
      {...props}
    />
  )
}

function ItemTitle({ className, style, ...props }: ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="item-title"
      className={cn(
        sizeClasses.type.body,
        "line-clamp-1 flex w-fit items-center gap-2 text-foreground underline-offset-4",
        className,
      )}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function ItemDescription({ className, ...props }: ComponentProps<"p">) {
  const sizeClasses = useSize()
  return (
    <p
      data-slot="item-description"
      className={cn(
        sizeClasses.type.body,
        "line-clamp-2 text-left text-muted-foreground group-data-[size=xs]/item:text-caption [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

function ItemActions({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="item-actions" className={cn("flex items-center gap-2", className)} {...props} />
  )
}

function ItemHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="item-header"
      className={cn("flex basis-full items-center justify-between gap-2", className)}
      {...props}
    />
  )
}

function ItemFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="item-footer"
      className={cn("flex basis-full items-center justify-between gap-2", className)}
      {...props}
    />
  )
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
}
