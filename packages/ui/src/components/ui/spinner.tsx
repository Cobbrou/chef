import type { ComponentProps } from "react"
import { cn } from "cn"

import { Dotm3x3_1 } from "./dotm-3x3-1"

const onDocumentTimeline = (element: Element | null) => {
  for (const animation of element?.getAnimations({ subtree: true }) ?? []) animation.startTime = 0
}

// Chef's loading indicator: the Dot Matrix "Square Spiral" loader; a still gradient grid under reduced motion.
function Spinner({
  className,
  style,
  ...props
}: Omit<ComponentProps<"span">, "children" | "color" | "onMouseEnter" | "onMouseLeave">) {
  return (
    <Dotm3x3_1
      fit
      dotSize={3}
      cellPadding={2}
      ariaLabel="Loading"
      data-slot="spinner"
      className={cn(
        "size-4 shrink-0 text-muted-foreground in-[button]:text-current",
        className
      )}
      {...props}
      style={{ color: undefined, ...style }}
      ref={onDocumentTimeline}
    />
  )
}

export { Spinner }
