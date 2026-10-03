import { cn } from "cn"
import { IconLoader } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconLoader"

function Spinner({ className, ...props }: React.ComponentProps<typeof IconLoader>) {
  return (
    <IconLoader data-slot="spinner" role="status" aria-label="Loading" aria-hidden={false} className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
