import type { Mission } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { ContextMenuItem, ContextMenuSeparator } from "@chef/ui/components/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import { IconDelete } from "@pixilui/icons/react/delete";
import { IconMore } from "@pixilui/icons/react/more";
import { IconUndo } from "@pixilui/icons/react/undo";
import type { ComponentProps, ComponentType, MouseEvent, ReactNode } from "react";

import { PluginMissionMenuItems, useHasPluginMenuItems } from "../../../shared/plugins";

type ArchivedMissionMenu = {
  mission: Mission;
  restoreLabel: "Restore" | "Unarchive";
  disabled: boolean;
  deletable?: boolean;
  onRestore(): void;
  onDelete(): void;
};

function ArchivedMissionMenuItems({
  mission,
  restoreLabel,
  disabled,
  deletable = true,
  onRestore,
  onDelete,
  Item,
  Separator,
}: ArchivedMissionMenu & {
  Item: ComponentType<{
    variant?: "default" | "destructive";
    disabled?: boolean;
    onClick?: (event: MouseEvent) => void;
    children?: ReactNode;
  }>;
  Separator: ComponentType;
}) {
  const extended = useHasPluginMenuItems("mission-menu");

  return (
    <>
      <Item disabled={disabled} onClick={onRestore}>
        <IconUndo aria-hidden="true" />
        {restoreLabel}
      </Item>
      {extended && <Separator />}
      <PluginMissionMenuItems mission={mission} Item={Item} />
      <Separator />
      <Item variant="destructive" disabled={disabled || !deletable} onClick={onDelete}>
        <IconDelete aria-hidden="true" />
        Delete permanently
      </Item>
    </>
  );
}

export function ArchivedMissionContextMenuItems(props: ArchivedMissionMenu) {
  return (
    <ArchivedMissionMenuItems {...props} Item={ContextMenuItem} Separator={ContextMenuSeparator} />
  );
}

export function ArchivedMissionMoreActions({
  size,
  onOpenChange,
  ...menu
}: ArchivedMissionMenu & {
  size: ComponentProps<typeof Button>["size"];
  onOpenChange?: (open: boolean) => void;
}) {
  if (!useHasPluginMenuItems("mission-menu")) return null;

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={size}
            aria-label={`More actions for ${menu.mission.name}`}
          />
        }
      >
        <IconMore aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <ArchivedMissionMenuItems
          {...menu}
          Item={DropdownMenuItem}
          Separator={DropdownMenuSeparator}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
