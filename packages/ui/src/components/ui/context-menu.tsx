"use client"

import * as React from "react"
import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu"

import { cn } from "../fluid/lib/utils"
import type { SizeVariant } from "../fluid/lib/size-context"
import {
  MenuCheckboxRow,
  MenuContent,
  MenuExitProvider,
  MenuGroupRow,
  MenuItemRow,
  MenuLabelRow,
  MenuRadioGroupRow,
  MenuRadioRow,
  MenuSeparatorRow,
  MenuShortcutRow,
  MenuSub,
  MenuSubContent,
  MenuSubTriggerRow,
  type MenuContentProps,
} from "./menu-surface"
import { usePopupExit } from "./popup-exit"
import { spring } from "../fluid/lib/springs"

function ContextMenu({
  open,
  defaultOpen,
  onOpenChange,
  actionsRef,
  size,
  ...props
}: ContextMenuPrimitive.Root.Props & { size?: SizeVariant }) {
  const exit = usePopupExit({ open, defaultOpen, onOpenChange, actionsRef, tier: spring.fast })
  return (
    <MenuExitProvider open={exit.open} actionsRef={exit.actionsRef} sub={false} size={size}>
      <ContextMenuPrimitive.Root
        data-slot="context-menu"
        {...props}
        open={exit.rootOpen}
        onOpenChange={exit.onOpenChange}
        actionsRef={exit.actionsRef}
      />
    </MenuExitProvider>
  )
}

function ContextMenuPortal({ ...props }: ContextMenuPrimitive.Portal.Props) {
  return <ContextMenuPrimitive.Portal data-slot="context-menu-portal" {...props} />
}

function ContextMenuTrigger({ className, ...props }: ContextMenuPrimitive.Trigger.Props) {
  return (
    <ContextMenuPrimitive.Trigger
      data-slot="context-menu-trigger"
      className={
        typeof className === "function"
          ? (state) => cn("select-none", className(state))
          : cn("select-none", className)
      }
      {...props}
    />
  )
}

function ContextMenuContent({
  align = "start",
  alignOffset = 4,
  side = "right",
  sideOffset = 0,
  ...props
}: Omit<MenuContentProps, "anchor">) {
  return (
    <MenuContent
      slot="context-menu-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  )
}

function ContextMenuGroup(props: ContextMenuPrimitive.Group.Props) {
  return <MenuGroupRow slot="context-menu-group" {...props} />
}

function ContextMenuLabel(props: ContextMenuPrimitive.GroupLabel.Props & { inset?: boolean }) {
  return <MenuLabelRow slot="context-menu-label" {...props} />
}

function ContextMenuItem(
  props: ContextMenuPrimitive.Item.Props & {
    inset?: boolean
    variant?: "default" | "destructive"
  },
) {
  return <MenuItemRow slot="context-menu-item" {...props} />
}

function ContextMenuSub(props: ContextMenuPrimitive.SubmenuRoot.Props) {
  return <MenuSub slot="context-menu-sub" {...props} />
}

function ContextMenuSubTrigger(
  props: ContextMenuPrimitive.SubmenuTrigger.Props & { inset?: boolean },
) {
  return <MenuSubTriggerRow slot="context-menu-sub-trigger" {...props} />
}

function ContextMenuSubContent(props: React.ComponentProps<typeof ContextMenuContent>) {
  return <MenuSubContent slot="context-menu-sub-content" {...props} />
}

function ContextMenuCheckboxItem(
  props: ContextMenuPrimitive.CheckboxItem.Props & { inset?: boolean },
) {
  return <MenuCheckboxRow slot="context-menu-checkbox-item" {...props} />
}

function ContextMenuRadioGroup(props: ContextMenuPrimitive.RadioGroup.Props) {
  return <MenuRadioGroupRow slot="context-menu-radio-group" {...props} />
}

function ContextMenuRadioItem(props: ContextMenuPrimitive.RadioItem.Props & { inset?: boolean }) {
  return <MenuRadioRow slot="context-menu-radio-item" {...props} />
}

function ContextMenuSeparator(props: ContextMenuPrimitive.Separator.Props) {
  return <MenuSeparatorRow slot="context-menu-separator" {...props} />
}

function ContextMenuShortcut(props: React.ComponentProps<"span">) {
  return <MenuShortcutRow slot="context-menu-shortcut" {...props} />
}

export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuGroup,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuRadioGroup,
}
