import { IconChevronGrabberVertical } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronGrabberVertical";
import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import { IconSettingsGear2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsGear2";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@chef/ui/components/sidebar";
import { Link, useNavigate } from "@tanstack/react-router";

import chefLogo from "../../../assets/chef.svg";
import { InstanceMark, localInstanceId, useInstanceStore } from "../entities/instance";
import type { DesktopView } from "../shared/api";

export function InstanceSwitcher({ view }: { view: DesktopView }) {
  const { setOpenMobile } = useSidebar();
  const navigate = useNavigate();
  const remotes = useInstanceStore((state) => state.remotes);
  const activeId = useInstanceStore((state) => state.activeId);
  const switchTo = useInstanceStore((state) => state.switchTo);
  const localName = view.status === "ready" ? view.snapshot.machine.name : "This computer";
  const active = remotes.find((instance) => instance.id === activeId);

  const choose = (id: string) => {
    setOpenMobile(false);
    switchTo(id);
    const remote = remotes.find((instance) => instance.id === id);

    if (remote && !remote.account)
      void navigate({ to: "/instances/$instanceId/sign-in", params: { instanceId: id } });
    else void navigate({ to: "/" });
  };

  return (
    <SidebarHeader data-title-bar className="h-16 justify-center mac:h-24 mac:justify-end">
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <SidebarMenuButton
                  size="lg"
                  tooltip={`Instance: ${active?.name ?? localName}`}
                  aria-label={`Instance: ${active?.name ?? localName}. Switch instance`}
                />
              }
            >
              <img src={chefLogo} alt="" className="size-6 shrink-0" />
              <span className="grid min-w-0 flex-1 text-start leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate font-semibold">{active?.name ?? localName}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {active ? (active.account?.email ?? active.address) : "This computer"}
                </span>
              </span>
              <IconChevronGrabberVertical
                aria-hidden="true"
                className="ms-auto group-data-[collapsible=icon]:hidden"
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Instances</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={activeId} onValueChange={(id: string) => choose(id)}>
                  <DropdownMenuRadioItem value={localInstanceId}>
                    <InstanceMark remote={false} />
                    <span className="min-w-0 truncate">{localName}</span>
                  </DropdownMenuRadioItem>
                  {remotes.map((instance) => (
                    <DropdownMenuRadioItem key={instance.id} value={instance.id}>
                      <InstanceMark remote />
                      <span className="min-w-0 truncate">{instance.name}</span>
                      {!instance.account && (
                        <span className="ms-auto text-xs text-muted-foreground">Signed out</span>
                      )}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem render={<Link to="/instances/connect" />}>
                  <IconPlusMedium aria-hidden="true" />
                  Connect to an instance
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<Link to="/settings/instances" onClick={() => setOpenMobile(false)} />}
                >
                  <IconSettingsGear2 aria-hidden="true" />
                  Manage instances
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>
  );
}
