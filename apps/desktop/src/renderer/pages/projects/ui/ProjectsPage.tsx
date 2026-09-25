import { Button } from "@chef/ui/components/button";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, ArrowRightIcon, FolderKanbanIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";
import { ProjectDrawer } from "../../../features/manage-project";
import { RepositoryIcon } from "../../../entities/repository";
import { desktop, useDesktopState } from "../../../shared/api";

export function ProjectsPage({ projectId }: { projectId?: string }) {
  const { view } = useDesktopState();
  const project = view.status === "ready" ? view.snapshot.projects.find((item) => item.id === projectId) : undefined;
  useEffect(() => {
    if (view.status !== "ready" || (projectId !== undefined && !project)) return;
    void desktop.request({ type: "select-project", projectId: projectId ?? null }).catch(() => toast.error("La dernière destination n’a pas pu être enregistrée."));
  }, [projectId, project?.id, view.status]);
  if (view.status !== "ready") return null;

  if (projectId !== undefined) return <section className="space-y-7 px-4 py-8 sm:px-8">
    <Button variant="ghost" render={<Link to="/" />} className="-ml-2 min-h-10"><ArrowLeftIcon aria-hidden="true" />Retour aux projets</Button>
    {project ? <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0"><h1 className="break-words text-2xl font-semibold tracking-tight">{project.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{project.repositories.length} {project.repositories.length === 1 ? "dépôt local" : "dépôts locaux"}</p></div>
        <ProjectDrawer key={project.id} project={project} trigger={<Button variant="outline" className="min-h-10"><Settings2Icon aria-hidden="true" />Modifier le projet</Button>} />
      </div>
      {project.repositories.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center">
        <FolderKanbanIcon aria-hidden="true" className="mx-auto size-8 text-muted-foreground" />
        <h2 className="mt-4 text-lg font-semibold">Aucun dépôt dans ce projet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">Votre groupe est prêt. Ajoutez un dépôt existant ou clonez-en un depuis Git avec « Modifier le projet ».</p>
      </div> : <ul aria-label="Dépôts du projet" className="grid gap-3">
        {project.repositories.map((repository) => <li key={repository.id} className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-3"><RepositoryIcon repository={repository} /><h2 className="min-w-0 break-words text-base font-semibold">{repository.name}</h2></div>
          <p className="mt-3 break-all font-mono text-xs leading-6 text-muted-foreground">{repository.repositoryPath}</p>
          {repository.remoteUrl && <p className="mt-2 break-all text-xs text-muted-foreground">{repository.provider === "github" ? "GitHub" : repository.provider === "gitlab" ? "GitLab" : "Git"}{repository.owner ? ` · ${repository.owner}` : ""} · {repository.remoteUrl}</p>}
        </li>)}
      </ul>}
    </> : <div role="alert" className="rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Projet introuvable</h1><p className="mt-3 text-sm text-muted-foreground">Cette destination n’est pas disponible. Retrouvez vos projets dans la liste.</p></div>}
  </section>;

  return <section className="flex flex-1 flex-col px-4 py-8 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight">Projets</h1><p className="mt-2 text-sm text-muted-foreground">Un espace pour chaque produit, tous ses dépôts réunis.</p></div>
      <ProjectDrawer trigger={<Button className="min-h-10"><PlusIcon aria-hidden="true" />Créer un projet</Button>} />
    </div>
    {view.snapshot.projects.length === 0 ? <div className="m-auto max-w-md py-20 text-center">
      <div className="mx-auto grid size-14 place-items-center rounded-xl border bg-card"><FolderKanbanIcon aria-hidden="true" className="size-6 text-muted-foreground" /></div>
      <h2 className="mt-6 text-xl font-semibold">Aucun projet pour le moment</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">Commencez avec un dépôt local, un dépôt Git distant ou un nouveau groupe vide.</p>
    </div> : <ul aria-label="Liste des projets" className="mt-8 grid gap-3 md:grid-cols-2">
      {view.snapshot.projects.map((item) => <li key={item.id}><Link to="/projects/$projectId" params={{ projectId: item.id }} aria-label={`Ouvrir ${item.name}`}
        className="flex min-h-20 w-full items-center gap-4 rounded-xl border bg-card p-5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
        <RepositoryIcon repository={item.repositories.length === 1 ? item.repositories[0] : undefined} />
        <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{item.name}</span><span className="mt-1 block text-xs text-muted-foreground">{item.repositories.length} {item.repositories.length === 1 ? "dépôt" : "dépôts"}</span></span>
        <ArrowRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link></li>)}
    </ul>}
  </section>;
}
