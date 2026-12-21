"use client"

import * as React from "react"
import { Menu as MenuPrimitive } from "@base-ui/react/menu"
import { Menubar as MenubarPrimitive } from "@base-ui/react/menubar"

import { cn } from "../fluid/lib/utils"
import { useShape } from "../fluid/lib/shape-context"
import { SizeProvider, useSize, type SizeVariant } from "../fluid/lib/size-context"
import { FluidHoverHighlight } from "../fluid/fluid-hover-highlight"
import { HeldBackgrounds, composeHandlers, useFluidStrip } from "./fluid-strip"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "./dropdown-menu"

const TRIGGER_SELECTOR = "[data-slot=menubar-trigger]"
const MENUBAR_SELECTOR = "[data-slot=menubar]"
const HELD_ATTRIBUTES = ["data-popup-open"] as const
const isOpen = (element: HTMLElement) => element.hasAttribute("data-popup-open")

function assignRef<T>(target: React.Ref<T> | undefined, node: T | null) {
  if (typeof target === "function") target(node)
  else if (target) target.current = node
}

function Menubar({
  className,
  style,
  size,
  orientation = "horizontal",
  ref,
  children,
  onMouseEnter,
  onMouseMove,
  onMouseLeave,
  onClick,
  ...props
}: MenubarPrimitive.Props & { size?: SizeVariant }) {
  const shape = useShape()
  const sizeClasses = useSize(size)
  const strip = useFluidStrip<HTMLDivElement>({
    itemSelector: TRIGGER_SELECTOR,
    containerSelector: MENUBAR_SELECTOR,
    heldAttributes: HELD_ATTRIBUTES,
    isHeld: isOpen,
    axis: orientation === "vertical" ? "y" : "x",
  })
  const { setRef: setStripRef } = strip
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      setStripRef(node)
      assignRef(ref, node)
    },
    [ref, setStripRef],
  )
  const inset = sizeClasses.variant === "compact" ? 2 : 4
  const frameRadius =
    shape.variant === "pill"
      ? 9999
      : shape.variant === "sharp"
        ? shape.bgRadius
        : shape.bgRadius + inset + 1
  const ownStyle: React.CSSProperties = { borderRadius: frameRadius }

  const bar = (
    <MenubarPrimitive
      ref={setRef}
      data-slot="menubar"
      orientation={orientation}
      style={
        typeof style === "function"
          ? (state) => ({ ...ownStyle, ...style(state) })
          : { ...ownStyle, ...style }
      }
      className={(state) =>
        cn(
          "relative flex w-fit items-center gap-0.5 border border-border select-none data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
          sizeClasses.segmentPad,
          typeof className === "function" ? className(state) : className,
        )
      }
      onMouseEnter={composeHandlers(onMouseEnter, strip.handlers.onMouseEnter)}
      onMouseMove={composeHandlers(onMouseMove, strip.handlers.onMouseMove)}
      onMouseLeave={composeHandlers(onMouseLeave, strip.handlers.onMouseLeave)}
      onClick={composeHandlers(onClick, strip.handlers.onClick)}
      {...props}
    >
      <HeldBackgrounds
        items={strip.heldItems}
        glide
        slot="menubar-open-background"
        className={shape.bg}
      />
      <FluidHoverHighlight
        rect={strip.highlightRect}
        session={strip.session}
        className={shape.bg}
      />
      {children}
    </MenubarPrimitive>
  )

  return size ? <SizeProvider size={size}>{bar}</SizeProvider> : bar
}

function MenubarMenu(props: React.ComponentProps<typeof DropdownMenu>) {
  return <DropdownMenu data-slot="menubar-menu" {...props} />
}

function MenubarGroup(props: React.ComponentProps<typeof DropdownMenuGroup>) {
  return <DropdownMenuGroup data-slot="menubar-group" {...props} />
}

function MenubarPortal(props: React.ComponentProps<typeof DropdownMenuPortal>) {
  return <DropdownMenuPortal data-slot="menubar-portal" {...props} />
}

function MenubarTrigger({ className, ...props }: React.ComponentProps<typeof DropdownMenuTrigger>) {
  const shape = useShape()
  const sizeClasses = useSize()
  const rootClasses = cn(
    "relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap text-muted-foreground outline-none select-none transition-colors duration-80",
    "data-fluid-hover-active:text-foreground data-popup-open:text-foreground",
    "focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]",
    "disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
    sizeClasses.segmentItem,
    sizeClasses.itemPx,
    sizeClasses.gap,
    sizeClasses.text,
    sizeClasses.variant === "compact"
      ? "[&_svg:not([class*='size-'])]:size-3.5"
      : "[&_svg:not([class*='size-'])]:size-4",
    shape.item,
  )
  return (
    <DropdownMenuTrigger
      data-slot="menubar-trigger"
      className={
        typeof className === "function"
          ? (state) => cn(rootClasses, className(state))
          : cn(rootClasses, className)
      }
      {...props}
    />
  )
}

function MenubarContent({
  align = "start",
  alignOffset = -4,
  sideOffset = 8,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      data-slot="menubar-content"
      align={align}
      alignOffset={alignOffset}
      sideOffset={sideOffset}
      {...props}
    />
  )
}

function MenubarItem(props: React.ComponentProps<typeof DropdownMenuItem>) {
  return <DropdownMenuItem data-slot="menubar-item" {...props} />
}

function MenubarCheckboxItem(props: MenuPrimitive.CheckboxItem.Props & { inset?: boolean }) {
  return <DropdownMenuCheckboxItem data-slot="menubar-checkbox-item" {...props} />
}

function MenubarRadioGroup(props: React.ComponentProps<typeof DropdownMenuRadioGroup>) {
  return <DropdownMenuRadioGroup data-slot="menubar-radio-group" {...props} />
}

function MenubarRadioItem(props: MenuPrimitive.RadioItem.Props & { inset?: boolean }) {
  return <DropdownMenuRadioItem data-slot="menubar-radio-item" {...props} />
}

function MenubarLabel(props: React.ComponentProps<typeof DropdownMenuLabel> & { inset?: boolean }) {
  return <DropdownMenuLabel data-slot="menubar-label" {...props} />
}

function MenubarSeparator(props: React.ComponentProps<typeof DropdownMenuSeparator>) {
  return <DropdownMenuSeparator data-slot="menubar-separator" {...props} />
}

function MenubarShortcut(props: React.ComponentProps<typeof DropdownMenuShortcut>) {
  return <DropdownMenuShortcut data-slot="menubar-shortcut" {...props} />
}

function MenubarSub(props: React.ComponentProps<typeof DropdownMenuSub>) {
  return <DropdownMenuSub data-slot="menubar-sub" {...props} />
}

function MenubarSubTrigger(
  props: React.ComponentProps<typeof DropdownMenuSubTrigger> & { inset?: boolean },
) {
  return <DropdownMenuSubTrigger data-slot="menubar-sub-trigger" {...props} />
}

function MenubarSubContent(props: React.ComponentProps<typeof DropdownMenuSubContent>) {
  return <DropdownMenuSubContent data-slot="menubar-sub-content" {...props} />
}

export {
  Menubar,
  MenubarPortal,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarGroup,
  MenubarSeparator,
  MenubarLabel,
  MenubarItem,
  MenubarShortcut,
  MenubarCheckboxItem,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSub,
  MenubarSubTrigger,
  MenubarSubContent,
}
