"use client"

import * as React from "react"

import { useShape } from "../fluid/lib/shape-context"
import { cn } from "../fluid/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  const shape = useShape()
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse bg-hover motion-reduce:animate-none", shape.bg, className)}
      {...props}
    />
  )
}

export { Skeleton }
