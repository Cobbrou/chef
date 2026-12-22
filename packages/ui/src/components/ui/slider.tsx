"use client"

import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cva, type VariantProps } from "class-variance-authority"
import { useState, type PointerEvent } from "react"
import { cn } from "../fluid/lib/utils"

const sliderVariants = cva("", {
  variants: {
    size: {
      default: "",
      lg: "",
    },
  },
  defaultVariants: { size: "default" },
})

const SETTLE_CLASSES =
  "motion-safe:transition-[inset-inline-start,bottom,width,height,background-color] motion-safe:duration-160 motion-safe:ease-out group-data-[scrubbing]/slider:transition-none"

function useScrubbing() {
  const [scrubbing, setScrubbing] = useState(false)
  return {
    scrubbing,
    handlers: {
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (event.buttons !== 0 && !scrubbing) setScrubbing(true)
      },
      onPointerUp: () => setScrubbing(false),
      onPointerCancel: () => setScrubbing(false),
      onLostPointerCapture: () => setScrubbing(false),
    },
  }
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  step = 1,
  size = "default",
  getAriaValueText,
  ...props
}: SliderPrimitive.Root.Props &
  Pick<SliderPrimitive.Thumb.Props, "getAriaValueText"> &
  VariantProps<typeof sliderVariants>) {
  const { scrubbing, handlers } = useScrubbing()

  if (size === "lg") {
    return (
      <PipsSlider
        className={className}
        defaultValue={defaultValue}
        value={value}
        min={min}
        max={max}
        step={step}
        getAriaValueText={getAriaValueText}
        {...props}
      />
    )
  }

  const thumbCount = Array.isArray(value)
    ? value.length
    : Array.isArray(defaultValue)
      ? defaultValue.length
      : value !== undefined || defaultValue !== undefined
        ? 1
        : 2

  return (
    <SliderPrimitive.Root
      className={cn("group/slider data-horizontal:w-full data-vertical:h-full", className)}
      data-slot="slider"
      data-scrubbing={scrubbing || undefined}
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      step={step}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control
        {...handlers}
        className="relative flex w-full cursor-ew-resize touch-none items-center py-2 select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:cursor-ns-resize data-vertical:flex-col data-vertical:px-2 data-vertical:py-0"
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow overflow-hidden rounded-full border border-border select-none data-horizontal:mx-px data-horizontal:h-[18px] data-horizontal:w-full data-vertical:my-px data-vertical:h-full data-vertical:w-[18px]"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className={cn(
              "bg-selected/50 select-none data-horizontal:h-full data-vertical:w-full dark:bg-accent/40",
              SETTLE_CLASSES,
            )}
          />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbCount }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            index={index}
            getAriaValueText={getAriaValueText}
            className={cn(
              "relative flex size-5 shrink-0 items-center justify-center rounded-full outline-none select-none",
              "has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-[color:var(--focus-ring)]",
              "after:absolute after:-inset-2",
              "data-disabled:pointer-events-none",
              SETTLE_CLASSES,
            )}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none block size-4 rounded-full bg-white shadow-sm"
            />
          </SliderPrimitive.Thumb>
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

function PipsSlider({
  className,
  min,
  max,
  step,
  value,
  defaultValue,
  getAriaValueText,
  onValueChange,
  ...props
}: SliderPrimitive.Root.Props & {
  min: number
  max: number
  step: number
} & Pick<SliderPrimitive.Thumb.Props, "getAriaValueText">) {
  const { scrubbing, handlers } = useScrubbing()
  const steps = Math.max(1, Math.round((max - min) / step))
  const [uncontrolled, setUncontrolled] = useState<number>([defaultValue ?? min].flat()[0] ?? min)
  const current = value === undefined ? uncontrolled : ([value].flat()[0] ?? min)

  return (
    <SliderPrimitive.Root
      className={cn("group/slider w-full", className)}
      data-slot="slider"
      data-size="lg"
      data-scrubbing={scrubbing || undefined}
      min={min}
      max={max}
      step={step}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next, eventDetails) => {
        onValueChange?.(next, eventDetails)
        if (eventDetails.isCanceled) return
        if (value === undefined) setUncontrolled([next].flat()[0] ?? min)
      }}
      thumbAlignment="center"
      {...props}
    >
      <SliderPrimitive.Control
        {...handlers}
        className={cn(
          "group/slider-control relative flex h-8 w-full cursor-ew-resize touch-none items-center overflow-hidden rounded-lg border border-border px-3 outline-1 outline-offset-2 outline-transparent select-none",
          "motion-safe:transition-[outline-color] motion-safe:duration-80",
          "has-[:focus-visible]:outline-[color:var(--focus-ring)]",
          "data-disabled:cursor-not-allowed data-disabled:opacity-50",
        )}
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative h-full w-full select-none"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className={cn(
              "absolute inset-y-0 bg-active select-none before:absolute before:inset-y-0 before:right-full before:w-3 before:bg-active",
              SETTLE_CLASSES,
            )}
          />
          {Array.from({ length: steps + 1 }, (_, index) => {
            const tickValue = min + index * step
            return (
              <span
                key={index}
                aria-hidden="true"
                data-slot="slider-tick"
                data-active={tickValue === current || undefined}
                className="pointer-events-none absolute top-1/2 size-[5px] -translate-1/2 rounded-full bg-muted-foreground opacity-30 motion-safe:transition-opacity motion-safe:duration-80 data-active:opacity-0"
                style={{ left: `${(index / steps) * 100}%` }}
              />
            )
          })}
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            getAriaValueText={getAriaValueText}
            className={cn(
              "absolute top-1/2 block h-4 w-0.5 rounded-full bg-foreground/25 outline-none select-none",
              "after:absolute after:inset-y-0 after:-inset-x-2",
              "group-hover/slider-control:h-[18px] group-hover/slider-control:bg-foreground/50",
              "has-[:focus-visible]:h-[18px] has-[:focus-visible]:bg-foreground",
              "data-disabled:pointer-events-none",
              SETTLE_CLASSES,
            )}
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
