import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@chef/ui/components/sidebar";
import { ArrowLeftIcon, ArrowRightIcon, FolderKanbanIcon, LoaderCircleIcon, MoonIcon, SunIcon } from "lucide-react";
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

function ProjectsSidebar({ selected }: { selected: boolean }) {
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
                  <SidebarMenuButton render={<Link to="/" aria-current={selected ? undefined : "page"} onClick={closeMobile} />} isActive={!selected} tooltip="Projets">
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

export function ProjectsPage({ projectId }: { projectId?: string }) {
  const [view, setView] = useState<View>({ status: "loading" });
  const hadConnected = useRef(false);
  const disconnected = useRef(false);
  const [repositoryPath, setRepositoryPath] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const project = view.status === "ready" ? view.snapshot.projects.find((item) => item.id === projectId) : undefined;

  const refresh = useCallback(async () => {
    setView({ status: "loading" });
    try {
      const snapshot = await desktop.request({ type: "snapshot" });
      if (!mounted.current) return;
      hadConnected.current = true;
      setView({ status: "ready", snapshot });
    } catch {
      if (mounted.current) setView({ status: "error" });
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const unsubscribeSnapshot = desktop.onSnapshotChange((snapshot) => {
      hadConnected.current = true;
      setView({ status: "ready", snapshot });
    });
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
    return () => {
      mounted.current = false;
      unsubscribe();
      unsubscribeSnapshot();
    };
  }, [refresh]);

  useEffect(() => {
    if (view.status !== "ready" || (projectId !== undefined && !project)) return;
    void desktop.request({ type: "select-project", projectId: projectId ?? null }).catch(() => {
      toast.error("La dernière destination n’a pas pu être enregistrée.");
    });
  }, [projectId, project?.id, view.status]);

  async function importProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImporting(true);
    setImportError(undefined);
    try {
      const snapshot = await desktop.request({ type: "import-project", path: repositoryPath });
      if (!mounted.current) return;
      setView({ status: "ready", snapshot });
      setRepositoryPath("");
      toast.success("Projet disponible dans votre liste");
    } catch (error) {
      if (!mounted.current) return;
      const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, "") : "Impossible d’importer ce dépôt. Réessayez.";
      setImportError(message);
      input.current?.focus();
    } finally {
      if (mounted.current) setImporting(false);
    }
  }

  return (
    <SidebarProvider>
      <ProjectsSidebar selected={projectId !== undefined} />

      <SidebarInset className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-8">
          <SidebarTrigger aria-label="Afficher ou masquer la navigation" className="size-9" />
          <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight">{projectId === undefined ? "Projets" : project?.name ?? "Projet"}</h1>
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
            {projectId !== undefined ? (
              <section className="space-y-6 px-4 py-8 sm:px-8">
                <Button variant="outline" render={<Link to="/" />} className="min-h-10">
                  <ArrowLeftIcon aria-hidden="true" /> Retour aux projets
                </Button>
                {project ? (
                  <div className="rounded-xl border bg-card p-6">
                    <h2 className="text-base font-semibold">Dépôt local</h2>
                    <p className="mt-3 break-all font-mono text-sm text-muted-foreground">{project.repositoryPath}</p>
                    <p className="mt-5 text-sm text-muted-foreground">Ce projet est enregistré sur cet ordinateur. Aucun compte n’est nécessaire.</p>
                  </div>
                ) : (
                  <div role="alert" className="rounded-xl border bg-card p-6">
                    <h2 className="text-lg font-semibold">Projet introuvable</h2>
                    <p className="mt-3 text-sm text-muted-foreground">Cette destination n’est pas disponible. Retrouvez vos projets dans la liste.</p>
                  </div>
                )}
              </section>
            ) : (
              <>
                <section aria-labelledby="import-heading" className="mx-4 mt-8 rounded-xl border bg-card p-5 sm:mx-8">
                  <h2 id="import-heading" className="text-base font-semibold">Importer un dépôt existant</h2>
                  <p id="repository-help" className="mt-2 text-sm text-muted-foreground">Indiquez le chemin absolu d’un dépôt Git sur cet ordinateur. Ses fichiers restent à leur place.</p>
                  <form onSubmit={(event) => void importProject(event)} className="mt-5 space-y-2">
                    <label htmlFor="repository-path" className="text-sm font-medium">Chemin du dépôt Git</label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Input ref={input} id="repository-path" name="repositoryPath" type="text" autoComplete="off"
                        placeholder="/home/vous/projets/mon-projet" value={repositoryPath} required
                        aria-invalid={Boolean(importError)} aria-describedby={importError ? "repository-help repository-error" : "repository-help"}
                        onChange={(event) => { setRepositoryPath(event.target.value); setImportError(undefined); }}
                        className="h-11 min-w-0 flex-1 font-mono text-sm" />
                      <Button type="submit" disabled={importing} className="min-h-11">
                        {importing && <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />}
                        Importer le projet
                      </Button>
                    </div>
                    {importError && <p id="repository-error" role="alert" className="text-sm text-destructive">{importError}</p>}
                  </form>
                </section>
            {view.snapshot.projects.length === 0 ? (
              <div className="grid flex-1 place-items-center px-8 py-12">
                <section className="max-w-md text-center">
                  <div aria-hidden="true" className="mx-auto mb-7 grid size-16 place-items-center rounded-2xl border bg-card shadow-sm">
                    <FolderKanbanIcon className="size-7 text-muted-foreground" />
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight">Aucun projet pour le moment</h2>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">Votre espace est prêt. Les projets que vous ajouterez apparaîtront ici.</p>
                </section>
              </div>
            ) : (
              <ul aria-label="Projets importés" className="grid gap-3 px-4 py-8 sm:px-8">
                {view.snapshot.projects.map((project) => (
                  <li key={project.id}>
                    <Link to="/projects/$projectId" params={{ projectId: project.id }}
                      aria-labelledby={`project-${project.id}-name`} aria-describedby={`project-${project.id}-path`}
                      className="flex min-h-16 items-center gap-4 rounded-xl border bg-card px-5 py-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                      <FolderKanbanIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span id={`project-${project.id}-name`} className="block break-words text-sm font-semibold">{project.name}</span>
                        <span id={`project-${project.id}-path`} className="mt-1 block break-all font-mono text-xs text-muted-foreground">{project.repositoryPath}</span>
                      </span>
                      <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
              </>
            )}
          </>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
