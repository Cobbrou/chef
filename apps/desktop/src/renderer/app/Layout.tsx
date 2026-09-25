import { Button } from "@chef/ui/components/button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from "@chef/ui/components/sidebar";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { FolderKanbanIcon, MoonIcon, PlusIcon, SettingsIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProjectDrawer } from "../features/manage-project";
import { RepositoryIcon } from "../entities/repository";
import { desktop, DesktopStateContext, type DesktopView } from "../shared/api";

function Navigation({ view }: { view: DesktopView }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { setOpenMobile } = useSidebar();
  return <Sidebar collapsible="icon">
    <SidebarHeader className="px-3 py-5">
      <Link to="/" onClick={() => setOpenMobile(false)} className="flex h-9 items-center gap-2 rounded-md px-2 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm text-primary-foreground">c</span><span className="group-data-[collapsible=icon]:hidden">chef.</span>
      </Link>
    </SidebarHeader>
    <SidebarContent><SidebarGroup>
      <div className="flex items-center justify-between pr-2 group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel>Projects</SidebarGroupLabel>
        <ProjectDrawer trigger={<Button type="button" variant="ghost" size="icon-sm" aria-label="Ajouter un projet" disabled={view.status !== "ready"}><PlusIcon aria-hidden="true" /></Button>} />
      </div>
      <SidebarGroupContent><nav aria-label="Navigation principale"><SidebarMenu>
        <SidebarMenuItem><SidebarMenuButton render={<Link to="/" aria-current={pathname === "/" ? "page" : undefined} onClick={() => setOpenMobile(false)} />} isActive={pathname === "/"} tooltip="Projets">
          <FolderKanbanIcon aria-hidden="true" /><span>Projets</span>
        </SidebarMenuButton></SidebarMenuItem>
        {view.status === "ready" && view.snapshot.projects.map((project) => {
          const selected = pathname === `/projects/${project.id}`;
          return <SidebarMenuItem key={project.id}><SidebarMenuButton render={<Link to="/projects/$projectId" params={{ projectId: project.id }}
            aria-label={project.name} aria-current={selected ? "page" : undefined} onClick={() => setOpenMobile(false)} />} isActive={selected} tooltip={project.name} className="gap-2">
            <RepositoryIcon repository={project.repositories.length === 1 ? project.repositories[0] : undefined} />
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            <span aria-label={`${project.repositories.length} dépôts`} className="ml-auto font-mono text-xs tabular-nums text-muted-foreground group-data-[collapsible=icon]:hidden">{project.repositories.length}</span>
          </SidebarMenuButton></SidebarMenuItem>;
        })}
      </SidebarMenu></nav></SidebarGroupContent>
    </SidebarGroup></SidebarContent>
    <SidebarFooter className="gap-3 p-3">
      <SidebarMenu><SidebarMenuItem><SidebarMenuButton render={<Link to="/settings" onClick={() => setOpenMobile(false)} aria-current={pathname === "/settings" ? "page" : undefined} />} isActive={pathname === "/settings"} tooltip="Réglages">
        <SettingsIcon aria-hidden="true" /><span>Réglages</span>
      </SidebarMenuButton></SidebarMenuItem></SidebarMenu>
      <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">Votre travail reste sur cet ordinateur.</p>
    </SidebarFooter>
  </Sidebar>;
}

export function Layout() {
  const [view, setView] = useState<DesktopView>({ status: "loading" });
  const { resolvedTheme, setTheme } = useTheme();
  const hadConnected = useRef(false);
  const disconnected = useRef(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setView({ status: "loading" });
    try {
      const snapshot = await desktop.request({ type: "snapshot" });
      if (request !== generation.current) return;
      hadConnected.current = true;
      setView({ status: "ready", snapshot });
    } catch { if (request === generation.current) setView({ status: "error" }); }
  }, []);
  useEffect(() => {
    const unsubscribeSnapshot = desktop.onSnapshotChange((snapshot) => {
      generation.current++;
      hadConnected.current = true;
      setView({ status: "ready", snapshot });
    });
    const unsubscribeConnection = desktop.onConnectionChange(({ connected }) => {
      if (!connected) {
        if (hadConnected.current && !disconnected.current) {
          disconnected.current = true;
          toast.error("Connexion au service local interrompue", { id: "service-connection" });
        }
        generation.current++;
        setView({ status: "error" });
      } else if (disconnected.current) {
        disconnected.current = false;
        toast.success("Service local reconnecté", { id: "service-connection" });
        void refresh();
      }
    });
    void refresh();
    return () => { generation.current++; unsubscribeSnapshot(); unsubscribeConnection(); };
  }, [refresh]);
  const dark = resolvedTheme === "dark";
  return <DesktopStateContext.Provider value={{ view, refresh }}><SidebarProvider>
    <button type="button" onClick={() => document.getElementById("main-content")?.focus()} className="sr-only fixed z-50 rounded-md bg-background p-3 focus:not-sr-only">Aller au contenu</button>
    <Navigation view={view} />
    <SidebarInset className="min-w-0">
      <header className="flex min-h-16 flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-8">
        <SidebarTrigger aria-label="Afficher ou masquer la navigation" className="size-9" />
        {view.status === "ready" && <code data-testid="machine-id" className="hidden rounded-md bg-muted px-2 py-1 font-mono text-[10px] text-muted-foreground lg:block">{view.snapshot.machine.id}</code>}
        <div className="ml-auto flex items-center gap-3">
          <Button type="button" variant="ghost" size="sm" aria-label={`Passer au thème ${dark ? "clair" : "sombre"}`} onClick={() => setTheme(dark ? "light" : "dark")}>
            {dark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}<span className="hidden sm:inline">Thème {dark ? "clair" : "sombre"}</span>
          </Button>
          <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><span aria-hidden="true" className={`size-2 rounded-full ${view.status === "ready" ? "bg-emerald-600" : view.status === "error" ? "bg-destructive" : "bg-amber-500"}`} />
            {view.status === "ready" ? "Service local connecté" : view.status === "error" ? "Service local déconnecté" : "Connexion au service local…"}</div>
        </div>
      </header>
      <div id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {view.status === "loading" ? <p role="status" className="grid flex-1 place-items-center p-8 text-sm text-muted-foreground">Connexion à votre espace local…</p>
          : view.status === "error" ? <section className="m-auto max-w-md px-8 py-12 text-center">
            <h1 className="text-xl font-semibold">Connexion interrompue</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Le service local n’est pas disponible. Vos données restent sur cet ordinateur.</p>
            <Button type="button" onClick={() => void refresh()} className="mt-6 min-h-11">Réessayer</Button>
          </section> : <Outlet />}
      </div>
    </SidebarInset>
  </SidebarProvider></DesktopStateContext.Provider>;
}
