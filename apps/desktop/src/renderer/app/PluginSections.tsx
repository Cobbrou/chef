import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chef/ui/components/collapsible";
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel } from "@chef/ui/components/sidebar";
import { IconForward } from "@pixilui/icons/react/forward";
import { useState } from "react";

import { type AddedSection, PluginPart, usePluginHost } from "../shared/plugins";

const closedKey = (section: AddedSection) => `chef.sidebar-section-closed:${section.key}`;

export function PluginSections() {
  const sections = usePluginHost((state) => state.additions.sections.sidebar);

  return sections.map((section) => <PluginSection key={section.key} section={section} />);
}

function PluginSection({ section }: { section: AddedSection }) {
  const [open, setOpen] = useState(() => localStorage.getItem(closedKey(section)) === null);
  const Content = section.component;

  function change(next: boolean) {
    if (next) localStorage.removeItem(closedKey(section));
    else localStorage.setItem(closedKey(section), "yes");

    setOpen(next);
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={change}
      render={
        <SidebarGroup
          role="group"
          aria-label={section.title}
          className="group-data-[collapsible=icon]:hidden"
        />
      }
    >
      <SidebarGroupLabel
        className="group/section-trigger h-7 w-full"
        render={<CollapsibleTrigger />}
      >
        <span className="min-w-0 truncate">{section.title}</span>
        <IconForward aria-hidden="true" className="ml-auto size-2! text-sidebar-foreground" />
      </SidebarGroupLabel>
      <CollapsibleContent render={<SidebarGroupContent />}>
        <PluginPart
          onFailure={section.onFailure}
          fallback={
            <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
              {section.title} stopped working. The error is on {section.pluginName}’s row in
              Marketplace › Plug-ins.
            </p>
          }
        >
          <Content />
        </PluginPart>
      </CollapsibleContent>
    </Collapsible>
  );
}
