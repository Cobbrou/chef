import type { ForgeProvider, ForgeRepository, Project } from "@chef/domain";
import type { ForgePage, RepositorySource, RequestField } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@chef/ui/components/sheet";
import { useNavigate } from "@tanstack/react-router";
import { FolderIcon, GitForkIcon, LoaderCircleIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { desktop, RequestError, userMessage } from "../../../shared/api";

type Mode = "local" | "git" | "new";

export function ProjectDrawer({ project, trigger }: { project?: Project; trigger: ReactElement }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [mode, setMode] = useState<Mode>();
  const [name, setName] = useState(project?.name ?? "");
  const [path, setPath] = useState("");
  const [provider, setProvider] = useState<"git" | ForgeProvider>("github");
  const [hostname, setHostname] = useState("github.com");
  const [url, setUrl] = useState("");
  const [parentPath, setParentPath] = useState("");
  const [directoryName, setDirectoryName] = useState("");
  const [forge, setForge] = useState<ForgePage>();
  const [loadingForge, setLoadingForge] = useState(false);
  const [forgeError, setForgeError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [errorField, setErrorField] = useState<RequestField>();
  const lifecycle = useRef(0);
  const isOpen = useRef(false);
  const lookup = useRef(0);
  const pathInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const parentInput = useRef<HTMLInputElement>(null);
  const directoryInput = useRef<HTMLInputElement>(null);
  const forgeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => { lifecycle.current++; lookup.current++; isOpen.current = false; }, []);

  function showError(message: string, field?: RequestField) {
    setError(message);
    setErrorField(field);
    const target = field === "name" ? nameInput.current : field === "path" ? pathInput.current
      : field === "parentPath" ? parentInput.current : field === "directoryName" ? directoryInput.current
      : field === "url" ? provider === "git" ? urlInput.current : forgeButton.current : null;
    target?.focus();
  }

  async function browse(target: "local" | "parent") {
    const session = lifecycle.current;
    try {
      const directory = await desktop.chooseDirectory();
      if (directory === null || !isOpen.current || session !== lifecycle.current) return;
      if (target === "local") {
        setPath(directory);
        if (!project && !name) setName(directory.split(/[\\/]/).filter(Boolean).at(-1) ?? "");
      } else setParentPath(directory);
    } catch (failure) { if (isOpen.current && session === lifecycle.current) showError(userMessage(failure)); }
  }

  async function loadForge(page = 1) {
    if (provider === "git") return;
    const request = ++lookup.current;
    setLoadingForge(true);
    setForgeError(undefined);
    try {
      const result = await desktop.forgeRepositories({ provider, hostname, page });
      if (request !== lookup.current) return;
      setForge((current) => page === 1 ? result : { ...result, repositories: [...(current?.repositories ?? []), ...result.repositories] });
    } catch (failure) {
      if (request === lookup.current) setForgeError(userMessage(failure));
    } finally {
      if (request === lookup.current) setLoadingForge(false);
    }
  }

  function selectRepository(repository: ForgeRepository) {
    setUrl(repository.url);
    setDirectoryName(repository.name);
    if (!project && !name) setName(repository.name);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!project && !name.trim()) { showError("Donnez un nom à ce projet.", "name"); return; }
    if (mode === "git" && !url) { showError("Sélectionnez un dépôt ou indiquez son URL Git.", "url"); return; }
    const session = lifecycle.current;
    const source: RepositorySource | null = mode === "new" ? null : mode === "local"
      ? { type: "local", path }
      : { type: "clone", provider, url, parentPath, directoryName };
    setBusy(true);
    setError(undefined);
    try {
      let createdProjectId: string | undefined;
      if (project && source) await desktop.request({ type: "attach-repository", projectId: project.id, source });
      else createdProjectId = (await desktop.createProject({ type: "create-project", name, source })).projectId;
      toast.success(project ? "Dépôt disponible dans le projet" : "Projet créé");
      if (!isOpen.current || session !== lifecycle.current) return;
      isOpen.current = false;
      setOpen(false);
      if (createdProjectId) await navigate({ to: "/projects/$projectId", params: { projectId: createdProjectId } });
    } catch (failure) {
      if (isOpen.current && session === lifecycle.current) showError(userMessage(failure), failure instanceof RequestError ? failure.field : undefined);
      else toast.error(userMessage(failure));
    } finally { if (session === lifecycle.current) setBusy(false); }
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project || busy) return;
    if (!name.trim()) { showError("Donnez un nom à ce projet.", "name"); return; }
    const session = lifecycle.current;
    setBusy(true);
    setError(undefined);
    try {
      await desktop.request({ type: "rename-project", projectId: project.id, name });
      toast.success("Nom du projet enregistré");
      if (isOpen.current && session === lifecycle.current) { isOpen.current = false; setOpen(false); }
    } catch (failure) {
      if (isOpen.current && session === lifecycle.current) showError(userMessage(failure), failure instanceof RequestError ? failure.field : undefined);
      else toast.error(userMessage(failure));
    } finally { if (session === lifecycle.current) setBusy(false); }
  }

  return (
    <Sheet open={open} onOpenChange={(next, details) => {
      if (details.event.type.startsWith("key")) setInstant(true);
      else if (details.reason === "outside-press") setInstant(false);
      lifecycle.current++;
      isOpen.current = next;
      setOpen(next);
      setBusy(false);
      if (next) {
        setName(project?.name ?? ""); setMode(undefined); setError(undefined); setErrorField(undefined); setPath(""); setUrl(""); setForge(undefined); setForgeError(undefined);
      }
      if (!next) { lookup.current++; setLoadingForge(false); }
    }}>
      <SheetTrigger render={trigger} onPointerDown={() => setInstant(false)} onKeyDown={() => setInstant(true)} />
      <SheetContent side="right" instant={instant} closeLabel="Fermer" className="project-drawer w-full gap-0 overflow-y-auto overscroll-contain sm:max-w-lg"
        onKeyDownCapture={() => setInstant(true)} onPointerDownCapture={() => setInstant(false)}>
        <SheetHeader className="border-b px-6 py-6 pr-12">
          <SheetTitle className="text-xl font-semibold">{project ? "Modifier le projet" : "Ajouter un projet"}</SheetTitle>
          <SheetDescription className="mt-2 leading-6">{project ? "Renommez ce groupe ou ajoutez un dépôt à son espace de travail." : "Réunissez les dépôts d’un même produit dans un Project."}</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 p-6">
          {project && <form onSubmit={(event) => void rename(event)} className="space-y-3">
            <label htmlFor="project-name" className="text-sm font-medium">Nom du projet</label>
            <Input ref={nameInput} id="project-name" value={name} required aria-invalid={Boolean(error) && errorField === "name"} aria-describedby={error && errorField === "name" ? "project-error" : undefined} onChange={(event) => { setName(event.target.value); setError(undefined); }} className="h-10" />
            <Button type="submit" variant="outline" disabled={busy}>Enregistrer le nom</Button>
          </form>}
          <div>
            <h3 className="mb-3 text-sm font-medium">{project ? "Ajouter un dépôt" : "Comment commencer ?"}</h3>
            <div className={`grid gap-2 ${project ? "grid-cols-2" : "grid-cols-3"}`}>
              {(["local", "git", ...(project ? [] : ["new"])] as Mode[]).map((choice) => {
                const Icon = choice === "local" ? FolderIcon : choice === "git" ? GitForkIcon : PlusIcon;
                return <Button key={choice} type="button" variant={mode === choice ? "secondary" : "outline"} aria-pressed={mode === choice}
                  disabled={busy} onClick={() => { setMode(choice); setError(undefined); }} className="h-auto min-h-20 flex-col gap-2 whitespace-normal py-3 text-center">
                  <Icon aria-hidden="true" className="size-5" />{choice === "local" ? "Local" : choice === "git" ? "Git" : "Nouveau projet"}
                </Button>;
              })}
            </div>
          </div>
          {mode && <form onSubmit={(event) => void submit(event)} className="space-y-5">
            {!project && <div className="space-y-2">
              <label htmlFor="project-name" className="text-sm font-medium">Nom du projet</label>
              <Input ref={nameInput} id="project-name" value={name} required aria-invalid={Boolean(error) && errorField === "name"} aria-describedby={error && errorField === "name" ? "project-error" : undefined} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder="Par exemple, mon produit" className="h-10" />
            </div>}
            {mode === "new" && <p className="text-sm leading-6 text-muted-foreground">Créez un groupe vide. Vous pourrez ensuite y ajouter vos dépôts client, API ou tout autre dépôt.</p>}
            {mode === "local" && <div className="space-y-2">
              <label htmlFor="repository-path" className="text-sm font-medium">Chemin du dépôt Git</label>
              <div className="flex gap-2">
                <Input ref={pathInput} id="repository-path" value={path} required aria-invalid={Boolean(error) && errorField === "path"} aria-describedby={error && errorField === "path" ? "project-error" : "local-help"}
                  onChange={(event) => { setPath(event.target.value); setError(undefined); }} placeholder="/chemin/vers/le/dépôt" className="h-10 min-w-0 font-mono" />
                <Button type="button" variant="outline" onClick={() => void browse("local")} className="h-10">Parcourir…</Button>
              </div>
              <p id="local-help" className="text-xs leading-5 text-muted-foreground">Choisissez un dépôt existant dans l’explorateur. Ses fichiers restent à leur place.</p>
            </div>}
            {mode === "git" && <div className="space-y-5">
              <div className="flex flex-wrap gap-2" aria-label="Source Git">
                {(["github", "gitlab", "git"] as const).map((choice) => <Button key={choice} type="button" size="sm" variant={provider === choice ? "secondary" : "outline"} aria-pressed={provider === choice}
                  onClick={() => { lookup.current++; setProvider(choice); setHostname(choice === "gitlab" ? "gitlab.com" : "github.com"); setForge(undefined); setForgeError(undefined); setUrl(""); setLoadingForge(false); }}>
                  {choice === "github" ? "GitHub" : choice === "gitlab" ? "GitLab" : "URL Git"}
                </Button>)}
              </div>
              {provider !== "git" ? <div className="space-y-3">
                <label htmlFor="forge-host" className="text-sm font-medium">Hôte de la forge</label>
                <Input id="forge-host" value={hostname} onChange={(event) => { lookup.current++; setHostname(event.target.value); setForge(undefined); setUrl(""); setLoadingForge(false); }} className="h-10" />
                <Button ref={forgeButton} type="button" variant="outline" aria-describedby={error && errorField === "url" ? "project-error" : undefined} disabled={loadingForge} onClick={() => void loadForge()}>Charger mes dépôts</Button>
                <p className="text-xs leading-5 text-muted-foreground">Utilise l’authentification locale de {provider === "github" ? "gh" : "glab"}. Aucun jeton n’est copié dans Chef.</p>
                {loadingForge && <p role="status" className="text-sm text-muted-foreground">Consultation de la forge…</p>}
                {forgeError && <p role="alert" className="text-sm text-destructive">{forgeError}</p>}
                {forge && <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Compte connecté : {forge.account}</p>
                  {forge.repositories.length === 0 ? <p className="text-sm">Aucun dépôt accessible sur cette forge.</p> : <ul aria-label="Dépôts de la forge" className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-1">
                    {forge.repositories.map((repository) => <li key={repository.fullName}><button type="button" aria-pressed={url === repository.url} onClick={() => selectRepository(repository)}
                      className="flex min-h-10 w-full items-center rounded-md px-3 py-2 text-left text-sm break-all hover:bg-accent aria-pressed:bg-accent focus-visible:outline-2 focus-visible:outline-ring">{repository.fullName}</button></li>)}
                  </ul>}
                  {forge.nextPage && <Button type="button" variant="ghost" disabled={loadingForge} onClick={() => void loadForge(forge.nextPage ?? 1)}>Afficher plus de dépôts</Button>}
                </div>}
              </div> : <div className="space-y-2">
                <label htmlFor="git-url" className="text-sm font-medium">URL du dépôt Git</label>
                <Input ref={urlInput} id="git-url" value={url} required aria-invalid={Boolean(error) && errorField === "url"} aria-describedby={error && errorField === "url" ? "project-error" : undefined} onChange={(event) => { setUrl(event.target.value); setError(undefined); }} placeholder="https://forge.exemple/équipe/dépôt.git" className="h-10 font-mono" />
                <p className="text-xs text-muted-foreground">HTTPS, SSH ou dépôt local. Utilisez votre authentification Git habituelle, sans jeton dans l’URL.</p>
              </div>}
              {provider !== "git" && url && <p className="break-all text-sm">Dépôt sélectionné : {forge?.repositories.find((repository) => repository.url === url)?.fullName}</p>}
              <div className="space-y-2">
                <label htmlFor="clone-parent" className="text-sm font-medium">Dossier parent</label>
                <div className="flex gap-2"><Input ref={parentInput} id="clone-parent" value={parentPath} required aria-invalid={Boolean(error) && errorField === "parentPath"} aria-describedby={error && errorField === "parentPath" ? "project-error" : undefined} onChange={(event) => { setParentPath(event.target.value); setError(undefined); }} className="h-10 min-w-0 font-mono" />
                  <Button type="button" variant="outline" onClick={() => void browse("parent")} className="h-10">Parcourir…</Button></div>
              </div>
              <div className="space-y-2"><label htmlFor="clone-name" className="text-sm font-medium">Nom du dossier</label>
                <Input ref={directoryInput} id="clone-name" value={directoryName} required aria-invalid={Boolean(error) && errorField === "directoryName"} aria-describedby={error && errorField === "directoryName" ? "project-error" : undefined} onChange={(event) => { setDirectoryName(event.target.value); setError(undefined); }} className="h-10" />
                <p className="text-xs text-muted-foreground">Un nouveau dossier sera créé dans le dossier parent. Un dossier existant ne sera jamais remplacé.</p>
              </div>
            </div>}
            <Button type="submit" disabled={busy} className="min-h-11 w-full">{busy && <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />}{project ? "Ajouter le dépôt" : "Créer le projet"}</Button>
            {busy && <p role="status" className="text-sm text-muted-foreground">{mode === "git" ? "Clonage du dépôt en cours…" : "Enregistrement en cours…"}</p>}
          </form>}
          {error && <p id="project-error" role="alert" className="text-sm leading-6 text-destructive">{error}</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}
