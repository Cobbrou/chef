import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@chef/ui/components/command";
import type { ComponentProps, ReactNode } from "react";

export function CommandPaletteView(
  props: Pick<
    ComponentProps<typeof CommandDialog>,
    "open" | "children" | "finalFocus" | "onOpenChange" | "onOpenChangeComplete"
  >,
) {
  return (
    <CommandDialog
      title="Command palette"
      description="Search missions, agents, pages and actions"
      {...props}
    />
  );
}

export function CommandPaletteSearchView({
  query,
  children,
  onQueryChange,
}: {
  query: string;
  children?: ReactNode;
  onQueryChange(query: string): void;
}) {
  return (
    <Command label="Search commands" shouldFilter={false} vimBindings={false}>
      <CommandInput
        placeholder="Search missions, agents, pages and actions…"
        onValueChange={onQueryChange}
      />
      <CommandList label="Commands" className="max-h-none flex-1">
        <CommandEmpty>No results for “{query.trim()}”</CommandEmpty>
        {children}
      </CommandList>
    </Command>
  );
}

export function CommandPaletteGroupView({
  heading,
  children,
}: {
  heading: string;
  children: ReactNode;
}) {
  return <CommandGroup heading={heading}>{children}</CommandGroup>;
}

export function CommandPaletteItemView({
  value,
  label,
  detail,
  icon,
  onSelect,
}: {
  value: string;
  label: string;
  detail?: string;
  icon: ReactNode;
  onSelect(): void;
}) {
  return (
    <CommandItem value={value} onSelect={onSelect}>
      {icon}
      <span className="min-w-0 truncate">{label}</span>
      {detail && (
        <CommandShortcut className="max-w-2/5 shrink-0">
          <span className="block truncate">{detail}</span>
        </CommandShortcut>
      )}
    </CommandItem>
  );
}
