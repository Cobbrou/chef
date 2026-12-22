import { useEffect, useRef, type ComponentProps, type RefObject } from "react"

import { cn } from "../fluid/lib/utils"
import { KeyCap, type KeyCapProps } from "../fluid/lib/key-cap"
import {
  formatShortcut,
  hasModifier,
  matchesShortcut,
  parseShortcut,
  useIsMac,
} from "../fluid/lib/shortcut"

const inTooltip =
  "in-data-[slot=tooltip-content]:bg-background/15 in-data-[slot=tooltip-content]:text-background"

type KbdProps = KeyCapProps & ComponentProps<"kbd">

function Kbd({ className, tone, ...props }: KbdProps) {
  return (
    <KeyCap
      data-slot="kbd"
      tone={tone}
      className={cn(
        "pointer-events-none gap-1 select-none [&_svg:not([class*='size-'])]:size-3",
        tone === undefined && inTooltip,
        className,
      )}
      {...props}
    />
  )
}

type KbdGroupProps = ComponentProps<"kbd"> & {
  keys?: string | readonly string[]
  tone?: KeyCapProps["tone"]
}

function KbdGroup({ className, keys, tone, children, ...props }: KbdGroupProps) {
  const mac = useIsMac()
  const caps =
    keys === undefined ? null : typeof keys === "string" ? formatShortcut(keys, mac) : keys
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex shrink-0 items-center gap-0.5 font-sans", className)}
      {...props}
    >
      {caps
        ? caps.map((key, i) => (
            <Kbd key={`${key}-${i}`} tone={tone}>
              {key}
            </Kbd>
          ))
        : children}
    </kbd>
  )
}

type UseKeyboardShortcutOptions = {
  enabled?: boolean
  scope?: RefObject<HTMLElement | null>
  repeat?: boolean
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  )
}

function useKeyboardShortcut(
  shortcut: string | null,
  handler: (event: KeyboardEvent) => void,
  { enabled = true, scope, repeat = false }: UseKeyboardShortcutOptions = {},
) {
  const handlerRef = useRef(handler)
  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!enabled || !shortcut) return
    const parsed = parseShortcut(shortcut)
    if (parsed.key === "") return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.repeat && !repeat)) return
      if (!matchesShortcut(event, parsed)) return
      if (!hasModifier(parsed) && isEditable(event.target)) return
      const active = document.activeElement
      const scopeElement = scope?.current
      if (scopeElement) {
        if (!scopeElement.contains(active)) return
      } else if (active?.closest("[data-keyboard-scope]")) {
        return
      }
      event.preventDefault()
      handlerRef.current(event)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [shortcut, enabled, scope, repeat])
}

export { Kbd, KbdGroup, useKeyboardShortcut }
export type { KbdProps, KbdGroupProps, UseKeyboardShortcutOptions }
