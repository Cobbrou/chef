import { useState } from "react"
import { cn } from "cn"

import { loaders, type DotMatrixRootProps } from "./dot-matrix-loader"

function Spinner({ className, ...props }: DotMatrixRootProps) {
  // Picked once per mount so a visible spinner never swaps shape mid-load.
  const [{ Component: Loader }] = useState(() => loaders[Math.floor(Math.random() * loaders.length)]!)

  return (
    <Loader
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      fit
      dotSize={4}
      cellPadding={2}
      className={cn("size-4 shrink-0", className)}
      {...props}
    />
  )
}

export { Spinner }
