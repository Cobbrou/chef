import { Button } from "@chef/ui/components/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@chef/ui/components/sidebar";
import { FolderKanbanIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import type { Snapshot } from "@chef/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { desktop } from "../../../shared/api";

type View =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; snapshot: Snapshot };

function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={`Passer au thème ${dark ? "clair" : "sombre"}`}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
      <span className="hidden sm:inline">Thème {dark ? "clair" : "sombre"}</span>
    </Button>
  );
}

function ProjectsSidebar() {
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 py-5">
        <Link to="/" onClick={closeMobile} className="flex h-9 items-center gap-2 rounded-md px-2 text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm text-primary-foreground">c</span>
          <span className="group-data-[collapsible=icon]:hidden">chef.</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Espace local</SidebarGroupLabel>
          <SidebarGroupContent>
            <nav aria-label="Navigation principale">
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton render={<Link to="/" aria-current="page" onClick={closeMobile} />} isActive tooltip="Projets">
                    <FolderKanbanIcon aria-hidden="true" />
                    <span>Projets</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="px-4 py-5 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
        Vos projets restent sur cet ordinateur.
      </SidebarFooter>
    </Sidebar>
  );
}

export function ProjectsPage() {
  const [view, setView] = useState<View>({ status: "loading" });
  const hadConnected = useRef(false);
  const disconnected = useRef(false);

  const refresh = useCallback(async () => {
    setView({ status: "loading" });
    try {
      const snapshot = await desktop.snapshot();
      hadConnected.current = true;
      setView({ status: "ready", snapshot });
    } catch {
      setView({ status: "error" });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = desktop.onConnectionChange(({ connected }) => {
      if (!connected) {
        if (hadConnected.current && !disconnected.current) {
          disconnected.current = true;
          toast.error("Connexion au service local interrompue", { id: "service-connection" });
        }
        setView((current) => current.status === "ready" ? { status: "error" } : current);
      } else if (disconnected.current) {
        disconnected.current = false;
        toast.success("Service local reconnecté", { id: "service-connection" });
      }
    });
    void refresh();
    return unsubscribe;
  }, [refresh]);

  return (
    <SidebarProvider>
      <ProjectsSidebar />

      <SidebarInset className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-8">
          <SidebarTrigger aria-label="Afficher ou masquer la navigation" className="size-9" />
          <h1 className="text-xl font-semibold tracking-tight">Projets</h1>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <ThemeSwitch />
            <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <span aria-hidden="true" className={`size-2 rounded-full ${view.status === "ready" ? "bg-emerald-600" : view.status === "error" ? "bg-destructive" : "bg-amber-500"}`} />
              {view.status === "ready" ? "Service local connecté" : view.status === "error" ? "Service local déconnecté" : "Connexion au service local…"}
            </div>
          </div>
        </header>

        {view.status === "loading" ? (
          <div role="status" className="grid flex-1 place-items-center px-8 text-sm text-muted-foreground">Connexion à votre espace local…</div>
        ) : view.status === "error" ? (
          <div className="grid flex-1 place-items-center px-8">
            <section className="max-w-md text-center">
              <div aria-hidden="true" className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-destructive/10 text-2xl text-destructive">!</div>
              <h2 className="text-xl font-semibold tracking-tight">Connexion interrompue</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Le service local n’est pas disponible. Vos données restent sur cet ordinateur.</p>
              <Button type="button" onClick={() => void refresh()} className="mt-7 min-h-11 px-5">Réessayer</Button>
            </section>
          </div>
        ) : (
          <>
            <div className="px-4 pt-9 text-xs text-muted-foreground sm:px-8">
              Machine locale <code className="ml-2 rounded-md bg-muted px-2 py-1 font-mono text-[11px] text-foreground" data-testid="machine-id">{view.snapshot.machine.id}</code>
            </div>
            {view.snapshot.projects.length === 0 ? (
              <div className="grid flex-1 place-items-center px-8 pb-20">
                <section className="max-w-md text-center">
                  <div aria-hidden="true" className="mx-auto mb-7 grid size-16 place-items-center rounded-2xl border bg-card shadow-sm">
                    <FolderKanbanIcon className="size-7 text-muted-foreground" />
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight">Aucun projet pour le moment</h2>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">Votre espace est prêt. Les projets que vous ajouterez apparaîtront ici.</p>
                </section>
              </div>
            ) : (
              <ul className="grid gap-3 px-4 py-8 sm:px-8">
                {view.snapshot.projects.map((project) => (
                  <li key={project.id} className="rounded-xl border bg-card px-5 py-4 text-sm font-medium">{project.name}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
