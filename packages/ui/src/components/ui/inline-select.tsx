import { Select as SelectPrimitive } from "@base-ui/react/select"

import { cn } from "../fluid/lib/utils"

function InlineSelectTrigger({ className, ...props }: SelectPrimitive.Trigger.Props) {
  return (
    <SelectPrimitive.Trigger
      data-slot="inline-select-trigger"
      className={cn(
        "-mx-1 inline-flex max-w-full cursor-pointer rounded-[0.35em] px-1 align-baseline font-[inherit] underline decoration-dashed decoration-[0.06em] underline-offset-[0.18em] outline-none select-none",
        "text-primary decoration-primary/40",
        "transition-[background-color,text-decoration-color,scale] duration-80 ease-out motion-reduce:transition-colors",
        "hover:bg-hover hover:decoration-primary/80 active:scale-[0.98] active:bg-active data-popup-open:bg-active data-popup-open:decoration-primary/80 motion-reduce:active:scale-100",
        "focus-visible:ring-1 focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-50 data-placeholder:text-muted-foreground data-placeholder:decoration-muted-foreground/50",
        "aria-invalid:ring-1 aria-invalid:ring-destructive",
        "*:data-[slot=select-value]:truncate",
        className,
      )}
      {...props}
    />
  )
}

export { InlineSelectTrigger }
