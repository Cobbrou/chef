"use client"

import * as React from "react"
import { motion } from "motion/react"
import {
  DayPicker,
  getDefaultClassNames,
  useDayPicker,
  type DayButton,
  type Locale,
} from "react-day-picker"

import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import {
  useFluidHover,
  useRegisterFluidHoverItem,
  type UseFluidHoverReturn,
} from "../fluid/hooks/use-fluid-hover"
import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { useShape } from "../fluid/lib/shape-context"
import { useSize } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"
import { Button } from "./button"
import { motionSafeProps } from "./popup-exit"

type ButtonVariant = React.ComponentProps<typeof Button>["variant"]

type CalendarGridContextValue = {
  registerItem: UseFluidHoverReturn["registerItem"] | undefined
  gridStart: number
  direction: number
  animateMonths: boolean
}

const CalendarGridContext = React.createContext<CalendarGridContextValue>({
  registerItem: undefined,
  gridStart: 0,
  direction: 0,
  animateMonths: false,
})

const CalendarButtonVariantContext = React.createContext<ButtonVariant>("ghost")

const INDEX_ATTR = "data-calendar-index"

function dayNumber(date: Date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
}

function isDisabledDay(element: HTMLElement) {
  return (
    (element instanceof HTMLButtonElement && element.disabled) ||
    element.getAttribute("aria-disabled") === "true"
  )
}

function Calendar({
  className,
  classNames,
  showOutsideDays,
  captionLayout = "label",
  buttonVariant = "ghost",
  locale,
  formatters,
  components,
  style,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: ButtonVariant
}) {
  const defaultClassNames = getDefaultClassNames()
  const sizeClasses = useSize()
  const compact = sizeClasses.variant === "compact"
  const multipleMonths = (props.numberOfMonths ?? 1) > 1

  return (
    <CalendarButtonVariantContext.Provider value={buttonVariant}>
      <DayPicker
        showOutsideDays={showOutsideDays ?? !multipleMonths}
        className={cn(
          "group/calendar w-fit bg-transparent p-2 text-foreground",
          compact ? "[--cell-size:32px]" : "[--cell-size:36px]",
          String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
          String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
          className,
        )}
        style={style}
        captionLayout={captionLayout}
        locale={locale}
        formatters={{
          formatMonthDropdown: (date) => date.toLocaleString(locale?.code, { month: "short" }),
          ...formatters,
        }}
        classNames={{
          root: cn("w-fit", defaultClassNames.root),
          months: cn(
            "relative isolate flex flex-col gap-4 md:flex-row md:gap-6",
            defaultClassNames.months,
          ),
          month: cn("relative z-[2] flex w-full flex-col", defaultClassNames.month),
          nav: cn(
            "absolute top-0 z-[3] flex items-center",
            multipleMonths ? "inset-x-0 justify-between" : "right-0 gap-0.5",
            defaultClassNames.nav,
          ),
          button_previous: cn("size-(--cell-size)", defaultClassNames.button_previous),
          button_next: cn("size-(--cell-size)", defaultClassNames.button_next),
          month_caption: cn(
            "mb-1 flex h-(--cell-size) w-full items-center",
            multipleMonths
              ? "justify-center px-(--cell-size)"
              : "justify-start pr-[calc(var(--cell-size)*2)] pl-2",
            defaultClassNames.month_caption,
          ),
          dropdowns: cn(
            "flex h-(--cell-size) items-center gap-1.5",
            sizeClasses.text,
            defaultClassNames.dropdowns,
          ),
          dropdown_root: cn(
            "relative rounded-lg transition-[background-color] duration-80 has-focus-visible:outline has-focus-visible:outline-1 has-focus-visible:outline-offset-2 has-focus-visible:outline-[color:var(--focus-ring)] hover:bg-hover",
            defaultClassNames.dropdown_root,
          ),
          dropdown: cn(
            "absolute inset-0 cursor-pointer bg-popover opacity-0",
            defaultClassNames.dropdown,
          ),
          caption_label: cn(
            "whitespace-nowrap text-foreground select-none",
            sizeClasses.text,
            captionLayout === "label"
              ? "[text-box:trim-both_cap_alphabetic]"
              : "flex h-(--cell-size) items-center gap-1 px-2 [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
            defaultClassNames.caption_label,
          ),
          month_grid: cn("w-full border-collapse", defaultClassNames.month_grid),
          weekdays: cn("flex", defaultClassNames.weekdays),
          weekday: cn(
            "flex h-[calc(var(--cell-size)*0.8)] w-(--cell-size) items-center justify-center font-normal text-muted-foreground select-none",
            sizeClasses.type.caption,
            defaultClassNames.weekday,
          ),
          week: cn("flex w-full", defaultClassNames.week),
          week_number_header: cn(
            "w-[calc(var(--cell-size)*0.75)] select-none",
            defaultClassNames.week_number_header,
          ),
          week_number: cn(
            "text-muted-foreground opacity-60 select-none tabular-nums",
            sizeClasses.type.caption,
            defaultClassNames.week_number,
          ),
          day: cn("relative size-(--cell-size) p-0 text-center select-none", defaultClassNames.day),
          range_start: cn(defaultClassNames.range_start),
          range_middle: cn(defaultClassNames.range_middle),
          range_end: cn(defaultClassNames.range_end),
          today: cn(defaultClassNames.today),
          outside: cn(defaultClassNames.outside),
          disabled: cn(defaultClassNames.disabled),
          hidden: cn("invisible", defaultClassNames.hidden),
          ...classNames,
        }}
        components={{
          Root: ({ className, rootRef, ...props }) => (
            <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />
          ),
          Months: CalendarMonths,
          Month: CalendarMonth,
          Day: CalendarDay,
          Chevron: CalendarChevron,
          CaptionLabel: ({ style, ...props }) => (
            <span style={{ ...style, fontVariationSettings: fontWeights.semibold }} {...props} />
          ),
          PreviousMonthButton: CalendarNavButton,
          NextMonthButton: CalendarNavButton,
          DayButton: ({ ...props }) => <CalendarDayButton locale={locale} {...props} />,
          WeekNumber: ({ children, ...props }) => (
            <td {...props}>
              <div className="flex h-(--cell-size) w-[calc(var(--cell-size)*0.75)] items-center justify-center text-center">
                {children}
              </div>
            </td>
          ),
          ...components,
        }}
        {...props}
      />
    </CalendarButtonVariantContext.Provider>
  )
}

function CalendarChevron({
  className,
  orientation,
  size,
}: {
  className?: string
  orientation?: "up" | "down" | "left" | "right"
  size?: number
  disabled?: boolean
}) {
  const icons = useIcons()
  const Icon =
    orientation === "left"
      ? icons["chevron-right"]
      : orientation === "right"
        ? icons["chevron-right"]
        : icons["chevron-down"]

  return (
    <Icon
      size={size && size < 24 ? size : 16}
      strokeWidth={1.5}
      className={cn(
        orientation === "left" && "rotate-180",
        orientation === "up" && "rotate-180",
        className,
      )}
    />
  )
}

function CalendarNavButton({
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const variant = React.useContext(CalendarButtonVariantContext)
  const disabled = props["aria-disabled"] === true || props["aria-disabled"] === "true"

  return (
    <Button
      variant={variant}
      size="icon-compact"
      className={cn("aria-disabled:opacity-50", className)}
      disabled={disabled}
      {...props}
    >
      {children}
    </Button>
  )
}

function CalendarMonths({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const { months } = useDayPicker()
  const shape = useShape()
  const containerRef = React.useRef<HTMLDivElement>(null)
  const hover = useFluidHover(containerRef, { axis: "xy", isItemDisabled: isDisabledDay })
  const { setActiveIndex, handlers } = hover

  const firstDay = months[0]?.weeks[0]?.days[0]?.date
  const gridStart = firstDay ? dayNumber(firstDay) : 0
  const monthKey = months[0] ? months[0].date.getTime() : 0
  const [lastMonthKey, setLastMonthKey] = React.useState(monthKey)
  const [direction, setDirection] = React.useState(0)
  const [snap, setSnap] = React.useState(false)
  const [animateMonths, setAnimateMonths] = React.useState(false)
  if (monthKey !== lastMonthKey) {
    setLastMonthKey(monthKey)
    setDirection(monthKey > lastMonthKey ? 1 : -1)
    setSnap(true)
    setAnimateMonths(true)
  }
  React.useEffect(() => {
    if (!snap || !hover.isMeasured) return
    const frame = requestAnimationFrame(() => setSnap(false))
    return () => cancelAnimationFrame(frame)
  }, [snap, hover.isMeasured])

  const context = React.useMemo(
    () => ({ registerItem: hover.registerItem, gridStart, direction, animateMonths }),
    [hover.registerItem, gridStart, direction, animateMonths],
  )

  return (
    <div
      ref={containerRef}
      data-slot="calendar-months"
      className={className}
      onMouseEnter={handlers.onMouseEnter}
      onMouseMove={(event) => {
        if (snap) setSnap(false)
        handlers.onMouseMove(event)
      }}
      onMouseLeave={handlers.onMouseLeave}
      onClick={handlers.onClick}
      onFocus={(event) => {
        const index = event.target.closest(`[${INDEX_ATTR}]`)?.getAttribute(INDEX_ATTR)
        if (index != null) setActiveIndex(Number(index))
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return
        setActiveIndex(null)
      }}
      {...props}
    >
      <FluidHoverHighlight
        hover={hover}
        className={cn("z-[1]", shape.bg)}
        transition={snap ? false : undefined}
      />
      <CalendarGridContext.Provider value={context}>{children}</CalendarGridContext.Provider>
    </div>
  )
}

function CalendarMonth({
  calendarMonth,
  displayIndex,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  calendarMonth: { date: Date }
  displayIndex: number
}) {
  const { direction, animateMonths } = React.useContext(CalendarGridContext)
  const key = calendarMonth.date.getTime()

  return (
    <motion.div
      key={key}
      data-slot="calendar-month"
      data-display-index={displayIndex}
      className={className}
      initial={animateMonths ? { opacity: 0, x: direction * 10 } : false}
      animate={{ opacity: 1, x: 0 }}
      transition={spring.moderate}
      {...motionSafeProps(props)}
    >
      {children}
    </motion.div>
  )
}

function CalendarDay({
  day,
  modifiers,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLTableCellElement> & {
  day: { date: Date; outside: boolean }
  modifiers: Record<string, boolean>
}) {
  const start = !!modifiers.range_start
  const end = !!modifiers.range_end
  const middle = !!modifiers.range_middle
  const inBand = !modifiers.hidden && !day.outside && (middle || (start && !end) || (end && !start))

  return (
    <td
      data-slot="calendar-day"
      data-today={modifiers.today || undefined}
      data-outside={day.outside || undefined}
      className={cn("group/day", className)}
      {...props}
    >
      {inBand && (
        <span
          aria-hidden
          data-slot="calendar-range-band"
          className={cn(
            "pointer-events-none absolute inset-y-0 bg-hover",
            start ? "left-1/2" : "left-0",
            end ? "right-1/2" : "right-0",
            "group-first-of-type/day:rounded-l-[2px] group-last-of-type/day:rounded-r-[2px]",
          )}
        />
      )}
      {children}
    </td>
  )
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  locale,
  style,
  children,
  ...props
}: React.ComponentProps<typeof DayButton> & { locale?: Partial<Locale> }) {
  const defaultClassNames = getDefaultClassNames()
  const grid = React.useContext(CalendarGridContext)
  const shape = useShape()
  const sizeClasses = useSize()
  const ref = React.useRef<HTMLButtonElement>(null)

  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus()
  }, [modifiers.focused])

  const index = dayNumber(day.date) - grid.gridStart
  useRegisterFluidHoverItem(day.outside ? undefined : grid.registerItem, index, ref)

  const selectedSingle =
    modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle
  const filled =
    !day.outside && (selectedSingle || !!modifiers.range_start || !!modifiers.range_end)
  const unavailable = !!modifiers.disabled

  return (
    <button
      ref={ref}
      type="button"
      data-slot="calendar-day-button"
      data-day={day.date.toLocaleDateString(locale?.code)}
      data-selected-single={selectedSingle || undefined}
      data-range-start={modifiers.range_start || undefined}
      data-range-end={modifiers.range_end || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      {...(day.outside ? {} : { [INDEX_ATTR]: index })}
      className={cn(
        "relative z-[2] flex size-(--cell-size) items-center justify-center p-0 tabular-nums select-none",
        "transition-[color,background-color,font-variation-settings] duration-80",
        shape.variant === "pill"
          ? "rounded-full"
          : shape.variant === "sharp"
            ? "rounded-[1px]"
            : "rounded-lg",
        sizeClasses.type.body,
        filled
          ? "bg-foreground text-background"
          : unavailable
            ? "cursor-default text-muted-foreground opacity-50"
            : day.outside
              ? "cursor-pointer text-muted-foreground opacity-60"
              : "cursor-pointer text-foreground",
        defaultClassNames.day,
        className,
      )}
      style={{
        ...style,
        fontVariationSettings: modifiers.today ? fontWeights.semibold : fontWeights.normal,
      }}
      {...props}
    >
      <span className="[text-box:trim-both_cap_alphabetic]">{children}</span>
      {modifiers.today && (
        <span
          aria-hidden
          data-slot="calendar-today-dot"
          className="absolute bottom-[14%] left-1/2 size-1 -translate-x-1/2 rounded-full bg-current"
        />
      )}
    </button>
  )
}

export { Calendar, CalendarDayButton }
