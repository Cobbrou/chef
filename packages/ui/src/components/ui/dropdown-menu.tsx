"use client"

import * as React from "react"
import { Menu as MenuPrimitive } from "@base-ui/react/menu"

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

function DropdownMenu({
  open,
  defaultOpen,
  onOpenChange,
  actionsRef,
  size,
  ...props
}: MenuPrimitive.Root.Props & { size?: SizeVariant }) {
  const exit = usePopupExit({ open, defaultOpen, onOpenChange, actionsRef, tier: spring.fast })
  return (
    <MenuExitProvider open={exit.open} actionsRef={exit.actionsRef} sub={false} size={size}>
      <MenuPrimitive.Root
        data-slot="dropdown-menu"
        {...props}
        open={exit.rootOpen}
        onOpenChange={exit.onOpenChange}
        actionsRef={exit.actionsRef}
      />
    </MenuExitProvider>
  )
}

function DropdownMenuPortal({ ...props }: MenuPrimitive.Portal.Props) {
  return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 6,
  ...props
}: MenuContentProps) {
  return (
    <MenuContent
      slot="dropdown-menu-content"
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  )
}

function DropdownMenuGroup(props: MenuPrimitive.Group.Props) {
  return <MenuGroupRow slot="dropdown-menu-group" {...props} />
}

function DropdownMenuLabel(props: MenuPrimitive.GroupLabel.Props & { inset?: boolean }) {
  return <MenuLabelRow slot="dropdown-menu-label" {...props} />
}

function DropdownMenuItem(
  props: MenuPrimitive.Item.Props & {
    inset?: boolean
    variant?: "default" | "destructive"
  },
) {
  return <MenuItemRow slot="dropdown-menu-item" {...props} />
}

function DropdownMenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
  return <MenuSub slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger(props: MenuPrimitive.SubmenuTrigger.Props & { inset?: boolean }) {
  return <MenuSubTriggerRow slot="dropdown-menu-sub-trigger" {...props} />
}

function DropdownMenuSubContent(props: React.ComponentProps<typeof DropdownMenuContent>) {
  return <MenuSubContent slot="dropdown-menu-sub-content" {...props} />
}

function DropdownMenuCheckboxItem(props: MenuPrimitive.CheckboxItem.Props & { inset?: boolean }) {
  return <MenuCheckboxRow slot="dropdown-menu-checkbox-item" {...props} />
}

function DropdownMenuRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
  return <MenuRadioGroupRow slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem(props: MenuPrimitive.RadioItem.Props & { inset?: boolean }) {
  return <MenuRadioRow slot="dropdown-menu-radio-item" {...props} />
}

function DropdownMenuSeparator(props: MenuPrimitive.Separator.Props) {
  return <MenuSeparatorRow slot="dropdown-menu-separator" {...props} />
}

function DropdownMenuShortcut(props: React.ComponentProps<"span">) {
  return <MenuShortcutRow slot="dropdown-menu-shortcut" {...props} />
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}
