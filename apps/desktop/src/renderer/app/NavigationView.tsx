import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chef/ui/components/collapsible";
import { KbdGroup } from "@chef/ui/components/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@chef/ui/components/sidebar";
import { IconEdit } from "@pixilui/icons/react/edit";
import { IconForward } from "@pixilui/icons/react/forward";
import { IconInbox } from "@pixilui/icons/react/inbox";
import { IconMore } from "@pixilui/icons/react/more";
import { IconNote } from "@pixilui/icons/react/note";
import { IconPullRequest } from "@pixilui/icons/react/pull-request";
import { IconSearch } from "@pixilui/icons/react/search";
import { IconSettings } from "@pixilui/icons/react/settings";
import { IconStore } from "@pixilui/icons/react/store";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import chefLogo from "../../../assets/chef.svg";

export function NavigationView({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sidebar collapsible="icon">
      {header}
      {children}
      {footer}
    </Sidebar>
  );
}

export function ChefHeaderView({ onNavigate }: { onNavigate(): void }) {
  return (
    <SidebarHeader data-title-bar className="h-10 justify-center mac:h-18 mac:justify-end">
      <Link
        to="/"
        aria-label="Chef home"
        onClick={onNavigate}
        className="flex h-6 items-center gap-2 rounded-control px-1 text-title weight-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        <img src={chefLogo} alt="" className="size-6 shrink-0 dark:invert" />
        <span className="group-data-[collapsible=icon]:hidden">chef.</span>
      </Link>
    </SidebarHeader>
  );
}

export function PageLinkView({
  title,
  path,
  icon,
  active,
  onNavigate,
}: {
  title: string;
  path: string;
  icon: ReactNode;
  active: boolean;
  onNavigate(): void;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="sm"
        tooltip={title}
        isActive={active}
        render={<Link to={path} onClick={onNavigate} />}
      >
        {icon}
        <span>{title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function MorePageLinkView({
  title,
  path,
  icon,
  active,
  onNavigate,
}: {
  title: string;
  path: string;
  icon: ReactNode;
  active: boolean;
  onNavigate(): void;
}) {
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        size="sm"
        isActive={active}
        render={<Link to={path} onClick={onNavigate} />}
      >
        {icon}
        <span>{title}</span>
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  );
}

export function MoreNavigationView({
  open,
  children,
  onOpenChange,
  onNavigate,
}: {
  open: boolean;
  children?: ReactNode;
  onOpenChange(open: boolean): void;
  onNavigate(): void;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} render={<SidebarMenuItem />}>
      <SidebarMenuButton size="sm" tooltip="More" render={<CollapsibleTrigger />}>
        <IconMore aria-hidden="true" />
        <span>More</span>
        <IconForward
          aria-hidden="true"
          className="ml-auto size-2! text-sidebar-foreground group-data-[collapsible=icon]:hidden"
        />
      </SidebarMenuButton>
      <CollapsibleContent className="group-data-[collapsible=icon]:hidden">
        <SidebarMenuSub>
          {children}
          <SidebarMenuSubItem>
            <SidebarMenuSubButton
              size="sm"
              render={<Link to="/settings/general" onClick={onNavigate} />}
            >
              <IconSettings aria-hidden="true" />
              <span>Settings</span>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function MainNavigationView({
  disabled,
  current,
  inbox,
  updates,
  pages,
  children,
  onNavigate,
  onSearch,
}: {
  disabled: boolean;
  current?: "new-mission" | "inbox" | "contributions" | "drafts";
  inbox: number;
  updates: number;
  pages?: ReactNode;
  children?: ReactNode;
  onNavigate(): void;
  onSearch(): void;
}) {
  return (
    <SidebarContent>
      <nav aria-label="Main">
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="Search"
                aria-haspopup="dialog"
                aria-keyshortcuts="Control+K Meta+K"
                onClick={onSearch}
              >
                <IconSearch aria-hidden="true" />
                <span>Search</span>
                <KbdGroup
                  keys="mod+k"
                  aria-hidden="true"
                  className="mr-2 ml-auto group-data-[collapsible=icon]:hidden"
                />
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="New mission"
                isActive={current === "new-mission"}
                disabled={disabled}
                render={
                  <Link
                    to="/"
                    search={{}}
                    state={() => ({ newMissionDraft: crypto.randomUUID() })}
                    onClick={onNavigate}
                  />
                }
              >
                <IconEdit aria-hidden="true" />
                <span>New mission</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="Inbox"
                isActive={current === "inbox"}
                render={<Link to="/inbox" onClick={onNavigate} />}
              >
                <IconInbox aria-hidden="true" />
                <span>Inbox</span>
              </SidebarMenuButton>
              {inbox > 0 && (
                <SidebarMenuBadge>
                  <span className="sr-only">Waiting for you: </span>
                  {inbox}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="Contributions"
                isActive={current === "contributions"}
                render={<Link to="/contributions" onClick={onNavigate} />}
              >
                <IconPullRequest aria-hidden="true" />
                <span>Contributions</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="Drafts"
                isActive={current === "drafts"}
                render={<Link to="/drafts" onClick={onNavigate} />}
              >
                <IconNote aria-hidden="true" />
                <span>Drafts</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                tooltip="Marketplace"
                render={<Link to="/marketplace/agents" onClick={onNavigate} />}
              >
                <IconStore aria-hidden="true" />
                <span>Marketplace</span>
              </SidebarMenuButton>
              {updates > 0 && (
                <SidebarMenuBadge>
                  <span className="sr-only">Updates available: </span>
                  {updates}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            {pages}
          </SidebarMenu>
        </SidebarGroup>
        {children}
      </nav>
    </SidebarContent>
  );
}
