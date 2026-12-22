"use client"

import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { fontWeights } from "../fluid/lib/font-weight"
import { useIcons } from "../fluid/lib/icon-context"
import { nestedRadius, useShape } from "../fluid/lib/shape-context"
import { useSize, type SizeVariant } from "../fluid/lib/size-context"
import { cn } from "../fluid/lib/utils"

const inputClasses = [
  "w-full min-w-0 border border-border bg-transparent text-foreground outline-none",
  "transition-[background-color,border-color] duration-80",
  "placeholder:text-muted-foreground",
  "hover:bg-hover",
  "aria-invalid:border-destructive/50",
  "focus:border-foreground/40 aria-invalid:focus:border-foreground/40 focus:hover:bg-transparent",
  "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  "file:mr-2 file:cursor-pointer file:border-0 file:bg-transparent file:p-0 file:font-[inherit] file:text-[length:inherit] file:text-foreground",
]

type InputProps = Omit<React.ComponentProps<"input">, "size"> & {
  size?: SizeVariant
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node)
  else if (ref) ref.current = node
}

function Input({ className, size, type = "text", style, onChange, ref, ...props }: InputProps) {
  const shape = useShape()
  const sizeClasses = useSize(size)
  const compact = sizeClasses.variant === "compact"
  const icons = useIcons()
  const FileIcon = icons.file
  const MinusIcon = icons.minus
  const PlusIcon = icons.plus
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const setInputRef = React.useCallback(
    (node: HTMLElement | null) => {
      const element = node instanceof HTMLInputElement ? node : null
      inputRef.current = element
      assignRef(ref, element)
    },
    [ref],
  )
  const [hasFile, setHasFile] = React.useState(false)
  const isFile = type === "file"
  const isNumber = type === "number"
  const wrapped = isFile || isNumber

  const stepInset = compact ? 2 : 4
  const stepRadius = nestedRadius(shape.bgRadius, stepInset)

  const step = (direction: 1 | -1) => {
    const el = inputRef.current
    if (!el || el.disabled || el.readOnly) return
    if (el.step === "any") {
      const min = el.min === "" ? -Infinity : Number(el.min)
      const max = el.max === "" ? Infinity : Number(el.max)
      const next = Math.min(max, Math.max(min, (Number(el.value) || 0) + direction))
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        el,
        String(next),
      )
    } else if (direction === 1) el.stepUp()
    else el.stepDown()
    el.dispatchEvent(new Event("input", { bubbles: true }))
  }

  const input = (
    <InputPrimitive
      ref={setInputRef}
      type={type}
      data-slot="input"
      className={cn(
        inputClasses,
        shape.input,
        sizeClasses.control,
        sizeClasses.px,
        sizeClasses.field,
        isFile && [compact ? "py-1 pl-7" : "py-[7px] pl-9", !hasFile && "text-muted-foreground"],
        isNumber && [
          "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          compact ? "pr-[54px]" : "pr-[68px]",
        ],
        !wrapped && className,
      )}
      style={{ fontVariationSettings: fontWeights.normal, ...style }}
      onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
        if (isFile) setHasFile(!!event.currentTarget.files?.length)
        onChange?.(event)
      }}
      {...props}
    />
  )

  if (isFile) {
    return (
      <span data-slot="input-file" className={cn("relative block w-full min-w-0", className)}>
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 flex -translate-y-1/2 transition-colors duration-80",
            compact ? "left-2.5" : "left-3",
            hasFile ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <FileIcon size={sizeClasses.icon} strokeWidth={1.5} />
        </span>
        {input}
      </span>
    )
  }

  if (isNumber) {
    const stepButton = (direction: 1 | -1) => {
      const Icon = direction === 1 ? PlusIcon : MinusIcon
      return (
        <button
          type="button"
          tabIndex={-1}
          aria-label={direction === 1 ? "Increase" : "Decrease"}
          disabled={props.disabled || props.readOnly}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => step(direction)}
          className={cn(
            "flex shrink-0 cursor-pointer items-center justify-center text-muted-foreground outline-none",
            "transition-colors duration-80 hover:bg-hover hover:text-foreground active:bg-active",
            "disabled:pointer-events-none disabled:opacity-50",
            compact ? "size-6" : "size-7",
          )}
          style={{ borderRadius: stepRadius }}
        >
          <Icon size={sizeClasses.icon} strokeWidth={1.5} />
        </button>
      )
    }

    return (
      <span data-slot="input-number" className={cn("relative block w-full min-w-0", className)}>
        {input}
        <span className="absolute inset-y-0 flex items-center" style={{ right: stepInset }}>
          {stepButton(-1)}
          {stepButton(1)}
        </span>
      </span>
    )
  }

  return input
}

export { Input, inputClasses }
export type { InputProps }
