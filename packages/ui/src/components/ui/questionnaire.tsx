"use client"

import * as React from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { Questionnaire as QuestionnairePrimitive } from "@shadcn/react/questionnaire"
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react"

import { buttonVariants, type Button } from "./button"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { useFluidHover } from "../fluid/hooks/use-fluid-hover"
import {
  SelectionBackgrounds,
  useMergeSplitBlocks,
  useSelectionRuns,
} from "../fluid/hooks/use-merge-split"
import { fontWeights } from "../fluid/lib/font-weight"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"

const ITEM_SLOT = "questionnaire-item"
const CHOICE_SELECTOR = "[data-slot=questionnaire-choice]"
const INDEX_ATTR = "data-questionnaire-choice-index"

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

function sameIndices(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

const EXIT_STYLES = [
  "position",
  "top",
  "left",
  "width",
  "margin",
  "pointer-events",
  "opacity",
  "transform",
]

function useStepTransitions(formRef: React.RefObject<HTMLFormElement | null>) {
  const reduceMotion = useReducedMotion() ?? false
  const reduceRef = React.useRef(reduceMotion)

  React.useEffect(() => {
    reduceRef.current = reduceMotion
  }, [reduceMotion])

  React.useLayoutEffect(() => {
    const form = formRef.current
    if (!form) return
    const running = new Map<HTMLElement, () => void>()
    const settle = (element: HTMLElement) => {
      running.get(element)?.()
      running.delete(element)
    }
    const resetStyles = (element: HTMLElement) => {
      for (const property of EXIT_STYLES) element.style.removeProperty(property)
    }

    const exit = (element: HTMLElement, entering: HTMLElement) => {
      const top = entering.offsetTop
      const left = entering.offsetLeft
      const width = entering.offsetWidth
      resetStyles(element)
      element.hidden = false
      element.setAttribute("aria-hidden", "true")
      element.style.position = "absolute"
      element.style.top = `${top}px`
      element.style.left = `${left}px`
      element.style.width = `${width}px`
      element.style.margin = "0"
      element.style.pointerEvents = "none"
      const controls = animate(element, { opacity: [1, 0] }, spring.moderate.exit)
      let done = false
      const finish = () => {
        if (done) return
        done = true
        controls.stop()
        running.delete(element)
        resetStyles(element)
        element.removeAttribute("aria-hidden")
        if (!element.hasAttribute("data-active")) element.hidden = true
      }
      running.set(element, finish)
      void controls.then(finish)
    }

    const enter = (element: HTMLElement, forward: boolean) => {
      const { type, duration, bounce } = spring.moderate
      const transition = { type, duration, bounce }
      const keyframes = reduceRef.current
        ? { opacity: [0, 1] }
        : { opacity: [0, 1], x: [forward ? 12 : -12, 0] }
      const controls = animate(element, keyframes, transition)
      let done = false
      const finish = () => {
        if (done) return
        done = true
        controls.stop()
        running.delete(element)
        resetStyles(element)
      }
      running.set(element, finish)
      void controls.then(finish)
    }

    const observer = new MutationObserver((records) => {
      const changed = new Set<HTMLElement>()
      for (const record of records) {
        const target = record.target
        if (target instanceof HTMLElement && target.dataset.slot === ITEM_SLOT) changed.add(target)
      }
      const items = Array.from(changed)
      const entering = items.find((element) => element.hasAttribute("data-active"))
      if (!entering) return
      const leaving = items.filter(
        (element) => element !== entering && !element.hasAttribute("data-active"),
      )
      if (leaving.length === 0) return
      const forward = leaving.every((element) =>
        Boolean(element.compareDocumentPosition(entering) & Node.DOCUMENT_POSITION_FOLLOWING),
      )
      settle(entering)
      for (const element of leaving) {
        settle(element)
        exit(element, entering)
      }
      enter(entering, forward)
    })
    observer.observe(form, { subtree: true, attributes: true, attributeFilter: ["data-active"] })
    return () => {
      observer.disconnect()
      for (const finish of Array.from(running.values())) finish()
    }
  }, [formRef])
}

function Questionnaire({
  className,
  ref,
  size,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Root> & { size?: SizeVariant }) {
  const formRef = React.useRef<HTMLFormElement | null>(null)
  useStepTransitions(formRef)

  const root = (
    <QuestionnairePrimitive.Root
      data-slot="questionnaire"
      ref={(node: HTMLFormElement | null) => {
        formRef.current = node
        assignRef(ref, node)
      }}
      className={cn("relative flex w-full min-w-0 flex-col gap-4", className)}
      {...props}
    />
  )
  return size ? <SizeProvider size={size}>{root}</SizeProvider> : root
}

function QuestionnaireProgress({
  className,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Progress>) {
  const sizeClasses = useSize()
  return (
    <QuestionnairePrimitive.Progress
      data-slot="questionnaire-progress"
      className={cn(
        "min-h-[1lh] w-fit min-w-[14ch] text-muted-foreground tabular-nums",
        sizeClasses.type.caption,
        className,
      )}
      {...props}
    />
  )
}

function QuestionnaireItem({
  className,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Item>) {
  return (
    <QuestionnairePrimitive.Item
      data-slot={ITEM_SLOT}
      className={cn("flex min-w-0 flex-col gap-3 border-0 p-0 outline-none", className)}
      {...props}
    />
  )
}

function QuestionnaireTitle({
  className,
  style,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Title>) {
  const sizeClasses = useSize()
  return (
    <QuestionnairePrimitive.Title
      data-slot="questionnaire-title"
      className={cn(
        "text-pretty text-foreground [&:not(:has(~[data-slot=questionnaire-description]))]:mb-3",
        sizeClasses.type.title,
        className,
      )}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}

function QuestionnaireDescription({
  className,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Description>) {
  const sizeClasses = useSize()
  return (
    <QuestionnairePrimitive.Description
      data-slot="questionnaire-description"
      className={cn("text-pretty text-muted-foreground", sizeClasses.type.body, className)}
      {...props}
    />
  )
}

function QuestionnaireChoices({
  className,
  children,
  ref,
  onMouseEnter,
  onMouseMove,
  onMouseLeave,
  onClick,
  onFocus,
  onBlur,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Choices>) {
  const shape = useShape()
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const hover = useFluidHover(containerRef, {
    isItemDisabled: (element) => element.hasAttribute("data-disabled"),
  })
  const { registerItem, setActiveIndex, itemRects, isMeasured, handlers } = hover
  const [checkedIndices, setCheckedIndices] = React.useState<number[]>([])
  const [multiple, setMultiple] = React.useState(false)
  const pointerInside = React.useRef(false)

  React.useLayoutEffect(() => {
    const list = containerRef.current
    if (!list) return
    const registered = new Map<number, HTMLElement>()
    const sync = () => {
      const rows = Array.from(list.querySelectorAll<HTMLElement>(CHOICE_SELECTOR))
      rows.forEach((row, index) => {
        if (registered.get(index) === row) return
        registered.set(index, row)
        row.setAttribute(INDEX_ATTR, String(index))
        registerItem(index, row)
      })
      for (const index of Array.from(registered.keys())) {
        if (index < rows.length) continue
        registered.delete(index)
        registerItem(index, null)
      }
      const checked = rows.flatMap((row, index) =>
        row.hasAttribute("data-checked") ? [index] : [],
      )
      setCheckedIndices((current) => (sameIndices(current, checked) ? current : checked))
      setMultiple(rows[0]?.getAttribute("data-type") === "checkbox")
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(list, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-checked", "data-disabled", "data-type"],
    })
    return () => {
      observer.disconnect()
      for (const index of Array.from(registered.keys())) registerItem(index, null)
      registered.clear()
    }
  }, [registerItem])

  const firstChecked = checkedIndices[0]
  const checkedRect =
    isMeasured && !multiple && firstChecked !== undefined ? (itemRects[firstChecked] ?? null) : null
  const runs = useSelectionRuns(multiple ? checkedIndices : [])
  const blocks = useMergeSplitBlocks(runs, isMeasured ? itemRects : [], shape.bgRadius)

  return (
    <QuestionnairePrimitive.Choices
      data-slot="questionnaire-choices"
      ref={(node: HTMLDivElement | null) => {
        containerRef.current = node
        assignRef(ref, node)
      }}
      onMouseEnter={(event) => {
        pointerInside.current = true
        handlers.onMouseEnter()
        onMouseEnter?.(event)
      }}
      onMouseMove={(event) => {
        pointerInside.current = true
        handlers.onMouseMove(event)
        onMouseMove?.(event)
      }}
      onMouseLeave={(event) => {
        pointerInside.current = false
        handlers.onMouseLeave()
        onMouseLeave?.(event)
      }}
      onClick={(event) => {
        handlers.onClick(event)
        onClick?.(event)
      }}
      onFocus={(event) => {
        onFocus?.(event)
        if (pointerInside.current || !(event.target instanceof HTMLElement)) return
        if (!event.target.matches(":focus-visible")) return
        const index = event.target.closest(CHOICE_SELECTOR)?.getAttribute(INDEX_ATTR)
        if (index != null) setActiveIndex(Number(index))
      }}
      onBlur={(event) => {
        onBlur?.(event)
        if (pointerInside.current) return
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return
        setActiveIndex(null)
      }}
      className={cn(
        "group/questionnaire-choices relative isolate flex min-w-0 flex-col gap-0.5",
        className,
      )}
      {...props}
    >
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      {multiple ? (
        <SelectionBackgrounds blocks={blocks} />
      ) : (
        <AnimatePresence>
          {checkedRect && (
            <motion.div
              key="checked"
              aria-hidden
              data-slot="questionnaire-choice-selected-background"
              className={cn("pointer-events-none absolute bg-active", shape.bg)}
              initial={false}
              animate={{
                top: checkedRect.top,
                left: checkedRect.left,
                width: checkedRect.width,
                height: checkedRect.height,
                opacity: 1,
              }}
              exit={{ opacity: 0, transition: spring.moderate.exit }}
              transition={{ ...spring.moderate, opacity: { duration: 0.08 } }}
            />
          )}
        </AnimatePresence>
      )}
      {children}
    </QuestionnairePrimitive.Choices>
  )
}

type ChoiceState = {
  checked: boolean
  disabled: boolean
  invalid: boolean
  shortcut: string | null
  type: "checkbox" | "radio"
}

const ChoiceStateContext = React.createContext<ChoiceState>({
  checked: false,
  disabled: false,
  invalid: false,
  shortcut: null,
  type: "radio",
})

function ChoiceIndicator() {
  const { checked, invalid, type } = React.useContext(ChoiceStateContext)
  const compact = useSize().variant === "compact"
  const sharp = useShape().variant === "sharp"

  return (
    <span
      aria-hidden="true"
      data-slot="questionnaire-choice-indicator"
      className={cn(
        "pointer-events-none relative mt-0.5 flex shrink-0 items-center justify-center border-[1.5px] border-solid transition-[border-color] duration-80",
        compact ? "size-3.5" : "size-4",
        type === "radio"
          ? "rounded-full"
          : sharp
            ? "rounded-none"
            : compact
              ? "rounded-sm"
              : "rounded-[5px]",
        checked
          ? "border-transparent"
          : invalid
            ? "border-destructive/50"
            : "border-border group-hover/questionnaire-choice:border-foreground/40",
      )}
    >
      <AnimatePresence initial={false}>
        {checked &&
          (type === "radio" ? (
            <motion.span
              key="dot"
              data-slot="questionnaire-choice-indicator-dot"
              className={cn("block rounded-full bg-foreground", compact ? "size-[7px]" : "size-2")}
              initial={{ opacity: 0, scale: 0.3 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.3, transition: spring.fast.exit }}
              transition={spring.fast}
            />
          ) : (
            <motion.svg
              key="check"
              data-slot="questionnaire-choice-indicator-check"
              width={compact ? 16 : 18}
              height={compact ? 16 : 18}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-foreground"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: spring.fast.exit }}
            >
              <motion.path
                d="M6 12L10 16L18 8"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={spring.fast}
              />
            </motion.svg>
          ))}
      </AnimatePresence>
    </span>
  )
}

function ChoiceLabel({ children }: { children: React.ReactNode }) {
  const { checked } = React.useContext(ChoiceStateContext)
  return (
    <QuestionnairePrimitive.ChoiceLabel
      data-slot="questionnaire-choice-label"
      className="flex min-w-0 flex-1 flex-col gap-0.5 text-foreground transition-[font-variation-settings] duration-80"
      style={{ fontVariationSettings: checked ? fontWeights.semibold : fontWeights.normal }}
    >
      {children}
    </QuestionnairePrimitive.ChoiceLabel>
  )
}

function QuestionnaireChoice({
  children,
  className,
  render,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Choice>) {
  const shape = useShape()
  const sizeClasses = useSize()
  const compact = sizeClasses.variant === "compact"

  return (
    <QuestionnairePrimitive.Choice
      data-slot="questionnaire-choice"
      className={cn(
        "group/questionnaire-choice relative flex cursor-pointer items-start text-start outline-none select-none",
        sizeClasses.text,
        shape.item,
        compact ? "min-h-8 gap-2 px-2.5 py-[7px]" : "min-h-10 gap-2.5 px-3 py-2.5",
        "has-[>input:focus-visible]:ring-1 has-[>input:focus-visible]:ring-[color:var(--focus-ring)]",
        "data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
      render={(renderProps, state) => {
        const choiceState: ChoiceState = {
          checked: state.checked === true,
          disabled: state.disabled === true,
          invalid: state.invalid === true,
          shortcut: typeof state.shortcut === "string" ? state.shortcut : null,
          type: state.type === "checkbox" ? "checkbox" : "radio",
        }
        let element: React.ReactElement | null
        if (typeof render === "function") element = render(renderProps, state)
        else if (React.isValidElement<Record<string, unknown>>(render))
          element = React.cloneElement(render, mergeProps(renderProps, render.props))
        else element = <label {...renderProps} />
        return (
          <ChoiceStateContext.Provider value={choiceState}>{element}</ChoiceStateContext.Provider>
        )
      }}
    >
      <QuestionnairePrimitive.ChoiceInput
        data-slot="questionnaire-choice-input"
        className="absolute inset-0 z-10 size-full cursor-pointer opacity-0"
      />
      <ChoiceIndicator />
      <ChoiceLabel>{children}</ChoiceLabel>
      <QuestionnairePrimitive.ChoiceShortcut
        data-slot="questionnaire-choice-shortcut"
        className={cn(
          "pointer-events-none ms-auto mt-px hidden h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[5px] bg-hover px-1 font-sans leading-none text-muted-foreground group-data-[shortcut]/questionnaire-choice:inline-flex",
          sizeClasses.type.micro,
        )}
      />
    </QuestionnairePrimitive.Choice>
  )
}

function QuestionnaireChoiceDescription({
  className,
  style,
  ...props
}: React.ComponentProps<"span">) {
  const sizeClasses = useSize()
  return (
    <span
      data-slot="questionnaire-choice-description"
      className={cn("text-muted-foreground", sizeClasses.type.caption, className)}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      {...props}
    />
  )
}

function QuestionnaireInput({
  className,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Input>) {
  const shape = useShape()
  const sizeClasses = useSize()
  return (
    <div
      data-slot="questionnaire-input-wrapper"
      className="group/questionnaire-input relative w-full min-w-0"
    >
      <QuestionnairePrimitive.Input
        data-slot="questionnaire-input"
        className={cn(
          "w-full min-w-0 border border-border bg-transparent text-foreground outline-none",
          "transition-[background-color,border-color] duration-80",
          "placeholder:text-muted-foreground hover:bg-hover",
          "focus:border-foreground/40 focus:hover:bg-transparent aria-invalid:border-destructive/50 aria-invalid:focus:border-foreground/40",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          shape.input,
          sizeClasses.control,
          sizeClasses.px,
          sizeClasses.field,
          className,
        )}
        {...props}
      />
    </div>
  )
}

function QuestionnaireError({
  className,
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Error>) {
  const sizeClasses = useSize()
  return (
    <QuestionnairePrimitive.Error
      data-slot="questionnaire-error"
      className={cn("text-destructive", sizeClasses.type.caption, className)}
      {...props}
    />
  )
}

function QuestionnaireActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="questionnaire-actions"
      className={cn(
        "grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:min-h-9",
        className,
      )}
      {...props}
    />
  )
}

type NavigationStyleProps = Pick<React.ComponentProps<typeof Button>, "size" | "variant">

function QuestionnairePrevious({
  children,
  className,
  size = "default",
  variant = "ghost",
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Previous> & NavigationStyleProps) {
  return (
    <QuestionnairePrimitive.Previous
      data-slot="questionnaire-previous"
      data-size={size}
      data-variant={variant}
      className={cn(
        buttonVariants({ size, variant }),
        "col-start-1 row-start-1 min-h-11 justify-self-start sm:min-h-0",
        className,
      )}
      {...props}
    >
      {children ?? "Previous"}
    </QuestionnairePrimitive.Previous>
  )
}

function QuestionnaireSkip({
  children,
  className,
  size = "default",
  variant = "ghost",
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Skip> & NavigationStyleProps) {
  return (
    <QuestionnairePrimitive.Skip
      data-slot="questionnaire-skip"
      data-size={size}
      data-variant={variant}
      className={cn(
        buttonVariants({ size, variant }),
        "col-start-2 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      {...props}
    >
      {children ?? "Skip"}
    </QuestionnairePrimitive.Skip>
  )
}

function QuestionnaireNext({
  children,
  className,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Next> & NavigationStyleProps) {
  return (
    <QuestionnairePrimitive.Next
      data-slot="questionnaire-next"
      data-size={size}
      data-variant={variant}
      className={cn(
        buttonVariants({ size, variant }),
        "col-start-3 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      {...props}
    >
      {children ?? "Next"}
    </QuestionnairePrimitive.Next>
  )
}

function QuestionnaireSubmit({
  children,
  className,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<typeof QuestionnairePrimitive.Submit> & NavigationStyleProps) {
  return (
    <QuestionnairePrimitive.Submit
      data-slot="questionnaire-submit"
      data-size={size}
      data-variant={variant}
      className={cn(
        buttonVariants({ size, variant }),
        "col-start-3 row-start-1 min-h-11 justify-self-end sm:min-h-0",
        className,
      )}
      {...props}
    >
      {children ?? "Submit"}
    </QuestionnairePrimitive.Submit>
  )
}

export {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
}
