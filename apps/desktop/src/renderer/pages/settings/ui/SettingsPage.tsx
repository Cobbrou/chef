import type { LocalTool } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { CheckCircle2Icon, CircleDashedIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { desktop, userMessage } from "../../../shared/api";

const descriptions: Record<LocalTool["id"], string> = {
  git: "Dépôts locaux et clonage depuis une URL Git.",
  gh: "Accès aux dépôts GitHub avec votre authentification locale.",
  glab: "Accès aux dépôts GitLab avec votre authentification locale.",
  codex: "CLI Codex — disponibilité uniquement, aucun agent lancé.",
  claude: "CLI Claude Code — disponibilité uniquement, aucun agent lancé.",
  opencode: "CLI OpenCode — disponibilité uniquement, aucun agent lancé.",
};

export function SettingsPage() {
  const [tools, setTools] = useState<ReadonlyArray<LocalTool>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true); setError(undefined);
    try {
      const result = await desktop.tools();
      if (request === generation.current) setTools(result);
    } catch (failure) { if (request === generation.current) setError(userMessage(failure)); }
    finally { if (request === generation.current) setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); return () => { generation.current++; }; }, [refresh]);
  return <section className="space-y-8 px-4 py-8 sm:px-8">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight">Réglages</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">Les outils disponibles pour le service local. Chef réutilise vos CLI et leur authentification, sans gérer vos jetons.</p></div>
      <Button type="button" variant="outline" disabled={loading} onClick={() => void refresh()} className="min-h-10"><RefreshCwIcon aria-hidden="true" />Actualiser les outils</Button>
    </div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Recherche des outils installés…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {(["git", "forge", "harness"] as const).map((category) => <section key={category} aria-labelledby={`tools-${category}`}>
      <h2 id={`tools-${category}`} className="mb-3 text-sm font-semibold">{category === "git" ? "Git" : category === "forge" ? "Forges" : "Harnesses d’agents"}</h2>
      <div className="divide-y rounded-xl border bg-card">{tools.filter((tool) => tool.category === category).map((tool) => {
        const Icon = tool.status === "installed" ? CheckCircle2Icon : tool.status === "missing" ? CircleDashedIcon : TriangleAlertIcon;
        return <article key={tool.id} aria-label={tool.id} className="flex flex-wrap items-start gap-3 p-5">
          <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${tool.status === "installed" ? "text-emerald-600" : "text-muted-foreground"}`} />
          <div className="min-w-0 flex-1"><h3 className="font-mono text-sm font-semibold">{tool.id}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{descriptions[tool.id]}</p>
            {tool.version && <p className="mt-2 break-all font-mono text-xs text-muted-foreground">{tool.version}</p>}
            {tool.status === "missing" && <p className="mt-2 text-xs text-muted-foreground">Installez ce CLI puis actualisez. Il doit être accessible dans le PATH du service local.</p>}
            {tool.status === "error" && <p className="mt-2 text-xs text-muted-foreground">Le CLI a été trouvé mais n’a pas répondu correctement à --version.</p>}
          </div><span className="rounded-md bg-muted px-2 py-1 text-xs">{tool.status === "installed" ? "Installé" : tool.status === "missing" ? "Non installé" : "Indisponible"}</span>
        </article>;
      })}</div>
    </section>)}
  </section>;
}
