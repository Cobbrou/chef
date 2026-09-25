import { IconArrowLeft } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowLeft";
import { IconChevronRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronRight";
import { IconEditSmall1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconEditSmall1";
import { IconMagnifyingGlass } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMagnifyingGlass";
import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import { IconSettingsGear2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsGear2";
import { IconSettingsSliderHor } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsSliderHor";
import type { Project } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chef/ui/components/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@chef/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";

import { RepositoryIcon } from "../entities/repository";
import { ProjectDrawer } from "../features/manage-project";
import { settingsSections } from "../pages/settings";
import type { DesktopView } from "../shared/api";

// Compact rows: 28px high, Button `sm` type size, 14px icons; muted until hovered or active.
const row = "text-[0.8rem] text-muted-foreground [&_img]:size-4";

function ProjectEntry({
  project,
  open,
  onOpenChange,
}: {
  project: Project;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const { state, isMobile, setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  const [instant, setInstant] = useState(false);

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        // A compact entry cannot show its Threads: reveal the navigation with this Project open.
        if (state === "collapsed" && !isMobile) {
          setSidebarOpen(true);
          onOpenChange(true);
        } else onOpenChange(next);
      }}
      data-instant={instant ? "" : undefined}
      className="project-entry"
      render={<SidebarMenuItem />}
    >
      <SidebarMenuButton
        size="sm"
        className={row}
        tooltip={project.name}
        render={
          <CollapsibleTrigger
            onPointerDown={() => setInstant(false)}
            onKeyDown={() => setInstant(true)}
          />
        }
      >
        <RepositoryIcon
          repository={project.repositories.length === 1 ? project.repositories[0] : undefined}
        />
        <span className="min-w-0 truncate">{project.name}</span>
        <IconChevronRight
          aria-hidden="true"
          className="size-1.5! text-sidebar-foreground group-data-panel-open/menu-button:rotate-90 group-data-[collapsible=icon]:hidden"
        />
      </SidebarMenuButton>
      <SidebarMenuAction
        showOnHover
        title="Project settings"
        render={
          <Link
            to="/settings/projects/$projectId"
            params={{ projectId: project.id }}
            aria-label={`${project.name} settings`}
            onClick={() => setOpenMobile(false)}
          />
        }
      >
        <IconSettingsSliderHor aria-hidden="true" />
      </SidebarMenuAction>
      <CollapsibleContent className="project-threads group-data-[collapsible=icon]:hidden">
        <p className="py-1 pr-2 pl-7 text-xs text-sidebar-foreground/60">No threads yet</p>
      </CollapsibleContent>
    </Collapsible>
  );
}

function NewThread() {
  const { state, isMobile } = useSidebar();

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <SidebarMenuButton
            size="sm"
            aria-disabled="true"
            className={`${row} cursor-default aria-disabled:pointer-events-auto aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground aria-disabled:active:bg-transparent`}
          />
        }
      >
        <IconEditSmall1 aria-hidden="true" />
        <span>New thread</span>
      </TooltipTrigger>
      <TooltipContent side="right">
        {state === "collapsed" && !isMobile
          ? "New thread · not available yet"
          : "Threads aren’t available yet"}
      </TooltipContent>
    </Tooltip>
  );
}

function ChefHeader() {
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarHeader className="h-10 justify-center py-0">
      <Link
        to="/"
        aria-label="Chef home"
        onClick={() => setOpenMobile(false)}
        className="flex h-7 items-center gap-2 rounded-md px-1 text-base font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-xs text-primary-foreground"
        >
          c
        </span>
        <span className="group-data-[collapsible=icon]:hidden">chef.</span>
      </Link>
    </SidebarHeader>
  );
}

function MainNavigation({
  view,
  openProjects,
  onProjectOpenChange,
}: {
  view: DesktopView;
  openProjects: ReadonlySet<string>;
  onProjectOpenChange(projectId: string, open: boolean): void;
}) {
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarContent>
      <nav aria-label="Main">
        <SidebarGroup className="py-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <NewThread />
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="sm"
                className={row}
                tooltip="Settings"
                render={<Link to="/settings/general" onClick={() => setOpenMobile(false)} />}
              >
                <IconSettingsGear2 aria-hidden="true" />
                <span>Settings</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="py-1">
          <div className="flex items-center justify-between pr-1 group-data-[collapsible=icon]:hidden">
            <SidebarGroupLabel className="h-7">Projects</SidebarGroupLabel>
            <ProjectDrawer
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Add project"
                  disabled={view.status !== "ready"}
                >
                  <IconPlusMedium aria-hidden="true" />
                </Button>
              }
            />
          </div>
          <SidebarGroupContent>
            <SidebarMenu>
              {view.status === "ready" &&
                view.snapshot.projects.map((project) => (
                  <ProjectEntry
                    key={project.id}
                    project={project}
                    open={openProjects.has(project.id)}
                    onOpenChange={(open) => onProjectOpenChange(project.id, open)}
                  />
                ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </nav>
    </SidebarContent>
  );
}

function SettingsNavigation({ pathname }: { pathname: string }) {
  const { setOpenMobile } = useSidebar();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const sections = settingsSections.filter((section) =>
    section.label.toLocaleLowerCase().includes(needle),
  );

  return (
    <SidebarContent>
      <SidebarGroup className="py-1">
        <SidebarMenu className="mb-2">
          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              className={row}
              tooltip="Exit settings"
              render={
                <Link to="/" aria-label="Exit settings" onClick={() => setOpenMobile(false)} />
              }
            >
              <IconArrowLeft aria-hidden="true" />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="relative mb-2 group-data-[collapsible=icon]:hidden">
          <IconMagnifyingGlass
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <SidebarInput
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-7 pl-7 text-[0.8rem] md:text-[0.8rem] [&::-webkit-search-cancel-button]:appearance-none"
          />
        </div>
        <nav aria-label="Settings">
          <SidebarMenu>
            {sections.map(({ to, label, icon: Icon }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);

              return (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton
                    size="sm"
                    className={row}
                    isActive={active}
                    tooltip={label}
                    render={
                      <Link
                        to={to}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                      />
                    }
                  >
                    <Icon aria-hidden="true" />
                    <span>{label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
          {sections.length === 0 && (
            <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">
              No settings match “{query.trim()}”
            </p>
          )}
        </nav>
      </SidebarGroup>
    </SidebarContent>
  );
}

export function Navigation({ view }: { view: DesktopView }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  // Owned here so expanded Projects survive a round trip through Settings.
  const [openProjects, setOpenProjects] = useState<ReadonlySet<string>>(() => new Set());
  const setProjectOpen = (projectId: string, open: boolean) =>
    setOpenProjects((current) => {
      const next = new Set(current);

      if (open) next.add(projectId);
      else next.delete(projectId);

      return next;
    });

  const inSettings = pathname === "/settings" || pathname.startsWith("/settings/");

  return (
    <Sidebar collapsible="icon" className="group-data-[side=left]:border-r-0">
      <ChefHeader />
      {inSettings ? (
        <SettingsNavigation pathname={pathname} />
      ) : (
        <MainNavigation
          view={view}
          openProjects={openProjects}
          onProjectOpenChange={setProjectOpen}
        />
      )}
    </Sidebar>
  );
}
