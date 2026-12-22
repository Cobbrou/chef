import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

import { cn } from "./utils";

const cap =
  "inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[2px] px-1 font-mono text-[length:var(--fs-micro,11px)] leading-none";

const tones = {
  default: "bg-foreground/[0.08] text-muted-foreground",
  inverted: "bg-background/15 text-background",
};

const isGlyph = (key: ReactNode) => typeof key === "string" && !/[a-z0-9]/i.test(key);

export function splitKeys(combo: string): string[] {
  return combo.match(/[⌘⇧⌥⌃]|[^⌘⇧⌥⌃+\s]+|\+$/g) ?? [];
}

const ARIA_KEY_NAMES: Record<string, string> = {
  "⌘": "Meta",
  Cmd: "Meta",
  "⇧": "Shift",
  "⌥": "Alt",
  Option: "Alt",
  "⌃": "Control",
  Ctrl: "Control",
  "↵": "Enter",
  "⏎": "Enter",
  Return: "Enter",
  "⌫": "Backspace",
  "⎋": "Escape",
  Esc: "Escape",
  "↑": "ArrowUp",
  "↓": "ArrowDown",
  "←": "ArrowLeft",
  "→": "ArrowRight",
  "␣": "Space",
};

export function ariaKeyShortcuts(keys: string | readonly string[]): string {
  return (typeof keys === "string" ? splitKeys(keys) : keys)
    .map((k) => ARIA_KEY_NAMES[k] ?? k)
    .join("+");
}

export interface KeyCapProps extends HTMLAttributes<HTMLElement> {
  tone?: keyof typeof tones;
}

const KeyCap = forwardRef<HTMLElement, KeyCapProps>(
  ({ tone = "default", className, children, ...props }, ref) => (
    <kbd
      ref={ref}
      className={cn(cap, tones[tone], isGlyph(children) && "font-sans", className)}
      {...props}
    >
      {children}
    </kbd>
  ),
);
KeyCap.displayName = "KeyCap";

export interface KeyCapsProps extends HTMLAttributes<HTMLElement> {
  keys: string | readonly string[];
  tone?: keyof typeof tones;
}

const KeyCaps = forwardRef<HTMLElement, KeyCapsProps>(
  ({ keys, tone, className, suppressHydrationWarning, ...props }, ref) => (
    <span
      ref={ref}
      className={cn("inline-flex shrink-0 items-center gap-0.5", className)}
      {...props}
    >
      {(typeof keys === "string" ? splitKeys(keys) : keys).map((key, i) => (
        <KeyCap key={`${key}-${i}`} tone={tone} suppressHydrationWarning={suppressHydrationWarning}>
          {key}
        </KeyCap>
      ))}
    </span>
  ),
);
KeyCaps.displayName = "KeyCaps";

export { KeyCap, KeyCaps };
