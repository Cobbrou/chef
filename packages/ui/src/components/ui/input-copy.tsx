"use client"

import { AnimatePresence, motion } from "motion/react"
import { useEffect, useId, useRef, useState, type ComponentProps, type MouseEvent } from "react"
import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { useShape } from "../fluid/lib/shape-context"
import { useSize, type SizeVariant } from "../fluid/lib/size-context"
import { spring } from "../fluid/lib/springs"
import { cn } from "../fluid/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip"

type InputCopyStatus = "idle" | "copied" | "error"

type InputCopyProps = Omit<ComponentProps<"div">, "children" | "onCopy"> & {
  value: string
  label?: string
  onCopy?: () => void
  disabled?: boolean
  variant?: "icon" | "button"
  align?: "right" | "left"
  size?: SizeVariant
}

const COPIED_FOR = 2000
const GLYPHS = { copied: "M6 12L10 16L18 8", error: "M9 9L15 15M15 9L9 15" }
const LABELS = { idle: "Copy", copied: "Copied", error: "Failed" }

function copyThroughSelection(value: string) {
  const textarea = document.createElement("textarea")
  textarea.value = value
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  textarea.style.fontSize = "16px"
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, textarea.value.length)
  try {
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}

function InputCopy({
  value,
  label,
  onCopy,
  disabled,
  variant = "icon",
  align = "right",
  size,
  className,
  onMouseEnter,
  onMouseLeave,
  ...props
}: InputCopyProps) {
  const CopyIcon = useIcons().copy
  const shape = useShape()
  const sizeClasses = useSize(size)
  const rowPadding = sizeClasses.variant === "compact" ? "py-1" : "py-2"
  const [status, setStatus] = useState<InputCopyStatus>("idle")
  const [copyCount, setCopyCount] = useState(0)
  const [hintOpen, setHintOpen] = useState(false)
  const [hint, setHint] = useState<"idle" | "result" | "suppressed">("idle")
  const hintWasOpen = useRef(false)
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mounted = useRef(true)
  const id = useId()
  const labelId = `${id}-label`
  const buttonId = `${id}-button`

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(resetTimer.current)
    }
  }, [])

  async function copy(event: MouseEvent) {
    const showResult = event.detail === 0 ? hintOpen : hintWasOpen.current
    let ok = true
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      ok = copyThroughSelection(value)
    }
    if (!mounted.current) return
    setStatus(ok ? "copied" : "error")
    setCopyCount((count) => count + 1)
    setHint(showResult ? "result" : "suppressed")
    if (ok) onCopy?.()
    clearTimeout(resetTimer.current)
    resetTimer.current = setTimeout(() => {
      setStatus("idle")
      setHint("suppressed")
    }, COPIED_FOR)
  }

  const action = (
    <span
      className={cn(
        "shrink-0 px-1.5 text-muted-foreground transition-colors duration-80 group-hover/input-copy:text-foreground",
        rowPadding,
        sizeClasses.text,
      )}
      style={{ fontVariationSettings: fontWeights.normal }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={status === "idle" ? "idle" : `${status}-${copyCount}`}
          className={cn(
            "flex items-center gap-1.5 [&_svg]:stroke-[1.5] [&_svg]:transition-[stroke-width] [&_svg]:duration-80 group-hover/input-copy:[&_svg]:stroke-2",
            status === "error" && "text-destructive",
          )}
          initial={{ opacity: 0, scale: status === "idle" ? 0.8 : 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={spring.fast}
        >
          {status === "idle" ? (
            <CopyIcon size={14} />
          ) : (
            <svg
              aria-hidden="true"
              width={14}
              height={14}
              viewBox="2 4 20 16"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <motion.path
                d={GLYPHS[status]}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1, transition: { duration: 0.08, ease: "easeOut" } }}
              />
            </svg>
          )}
          {variant === "button" && (
            <span className="inline-grid text-left select-none">
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                {LABELS.copied}
              </span>
              <span className="col-start-1 row-start-1">{LABELS[status]}</span>
            </span>
          )}
        </motion.span>
      </AnimatePresence>
    </span>
  )

  const text = (
    <code
      title={value}
      className={cn(
        "min-w-0 flex-1 truncate text-left font-mono text-foreground select-none",
        sizeClasses.text,
        rowPadding,
        align === "left" && "pl-1",
      )}
      style={{ fontVariationSettings: fontWeights.normal }}
    >
      <mark className="bg-transparent text-foreground transition-colors duration-80 group-hover/input-copy:bg-[color-mix(in_oklab,var(--fluid-accent)_20%,transparent)]">
        {value}
      </mark>
    </code>
  )

  const button = (
    <button
      id={buttonId}
      type="button"
      data-slot="input-copy-button"
      disabled={disabled}
      aria-label={
        status === "copied"
          ? "Copied"
          : status === "error"
            ? "Copy failed"
            : label
              ? "Copy"
              : "Copy to clipboard"
      }
      aria-labelledby={label ? `${buttonId} ${labelId}` : undefined}
      onPointerDownCapture={() => {
        hintWasOpen.current = hintOpen
      }}
      onClick={(event) => void copy(event)}
      className={cn(
        "group/input-copy flex w-full min-w-0 cursor-pointer items-center outline-none",
        "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
        shape.input,
      )}
    >
      {align === "left" && action}
      {text}
      {align === "right" && action}
    </button>
  )

  return (
    <div
      data-slot="input-copy"
      className={cn(
        "flex min-w-0 flex-col gap-0.5",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
      onMouseEnter={(event) => {
        setHint((current) => (current === "suppressed" ? "idle" : current))
        onMouseEnter?.(event)
      }}
      onMouseLeave={(event) => {
        setHint((current) => (current === "result" ? "suppressed" : current))
        onMouseLeave?.(event)
      }}
      {...props}
    >
      {label && (
        <span
          id={labelId}
          className={cn("text-muted-foreground", sizeClasses.text, align === "left" && "pl-1")}
          style={{ fontVariationSettings: fontWeights.normal }}
        >
          {label}
        </span>
      )}
      {variant === "icon" ? (
        <Tooltip
          open={hint === "result" || (hint === "idle" && hintOpen)}
          onOpenChange={setHintOpen}
        >
          <TooltipTrigger delay={500} render={button} />
          <TooltipContent sideOffset={2}>
            {hint === "idle"
              ? "Copy to clipboard"
              : status === "error"
                ? "Copy failed"
                : "Copied"}
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
    </div>
  )
}

export { InputCopy }
export type { InputCopyProps }
