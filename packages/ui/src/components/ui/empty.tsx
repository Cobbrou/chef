import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { useSize } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"
import { IconStack } from "./icon-stack"

function Empty({ className, ...props }: ComponentProps<"div">) {
  const shape = useShape()
  const compact = useSize().variant === "compact"
  return (
    <div
      data-slot="empty"
      className={cn(
        "flex w-full min-w-0 flex-1 flex-col items-center justify-center text-center text-balance",
        compact ? "gap-3 p-4" : "gap-4 p-6",
        shape.container,
        className,
      )}
      {...props}
    />
  )
}

function EmptyHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn("flex max-w-sm flex-col items-center gap-1", className)}
      {...props}
    />
  )
}

const emptyMediaVariants = cva(
  "mb-3 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "size-9 bg-hover text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
        stack: "[&_[data-slot=icon-stack-content]_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function EmptyMedia({
  className,
  variant = "default",
  children,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  const shape = useShape()

  if (variant === "stack") {
    return (
      <IconStack
        data-slot="empty-icon"
        data-variant={variant}
        className={cn(emptyMediaVariants({ variant }), className)}
        {...props}
      >
        {children}
      </IconStack>
    )
  }

  return (
    <div
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant }), variant === "icon" && shape.item, className)}
      {...props}
    >
      {children}
    </div>
  )
}

function EmptyTitle({ className, style, ...props }: ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="empty-title"
      className={cn(sizeClasses.type.subtitle, "text-foreground", className)}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function EmptyDescription({ className, ...props }: ComponentProps<"p">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="empty-description"
      className={cn(
        sizeClasses.type.body,
        "text-pretty text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

function EmptyContent({ className, ...props }: ComponentProps<"div">) {
  const sizeClasses = useSize()
  return (
    <div
      data-slot="empty-content"
      className={cn(
        sizeClasses.type.body,
        "flex w-full max-w-sm min-w-0 flex-col items-center gap-2 text-balance",
        className,
      )}
      {...props}
    />
  )
}

export { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyContent, EmptyMedia }
