"use client"

import * as React from "react"

import { useSize } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

function Label({ className, ...props }: React.ComponentProps<"label">) {
  const sizeClasses = useSize()
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 font-[550] text-foreground select-none",
        sizeClasses.type.body,
        "group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  )
}

export { Label }
