import type { Snapshot } from "@chef/protocol";
import { useCallback, useEffect, useState } from "react";
import { desktop } from "../../../shared/api";

type View =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; snapshot: Snapshot };

export function ProjectsPage() {
  const [view, setView] = useState<View>({ status: "loading" });

  const refresh = useCallback(async () => {
    setView({ status: "loading" });
    try {
      setView({ status: "ready", snapshot: await desktop.snapshot() });
    } catch {
      setView({ status: "error" });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = desktop.onConnectionChange(({ connected }) => {
      if (!connected) setView((current) => current.status === "ready" ? { status: "error" } : current);
    });
    void refresh();
    return unsubscribe;
  }, [refresh]);

  return (
    <div className="flex min-h-screen bg-surface text-ink">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-sidebar px-5 py-7">
        <div className="px-3 text-lg font-semibold tracking-tight">chef<span className="text-accent">.</span></div>
        <nav aria-label="Navigation principale" className="mt-11">
          <span aria-current="page" className="block rounded-lg bg-white px-3 py-2.5 text-sm font-medium shadow-[0_1px_3px_rgba(35,40,39,.06)]">Projets</span>
        </nav>
        <div className="mt-auto border-t border-line px-3 pt-5 text-xs leading-relaxed text-muted">
          Un espace pour vos projets locaux.
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-20 items-center justify-between gap-4 border-b border-line px-10">
          <h1 className="text-[1.4rem] font-semibold tracking-tight">Projets</h1>
          <div role="status" className="flex items-center gap-2 text-xs font-medium text-muted">
            <span aria-hidden="true" className={`size-2 rounded-full ${view.status === "ready" ? "bg-connected" : view.status === "error" ? "bg-error" : "bg-waiting"}`} />
            {view.status === "ready" ? "Service local connecté" : view.status === "error" ? "Service local déconnecté" : "Connexion au service local…"}
          </div>
        </header>

        {view.status === "loading" ? (
          <div role="status" className="grid flex-1 place-items-center px-8 text-sm text-muted">Connexion à votre espace local…</div>
        ) : view.status === "error" ? (
          <div className="grid flex-1 place-items-center px-8">
            <section className="max-w-md text-center">
              <div aria-hidden="true" className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-error-soft text-2xl text-error">!</div>
              <h2 className="text-xl font-semibold tracking-tight">Connexion interrompue</h2>
              <p className="mt-3 text-sm leading-6 text-muted">Le service local n’est pas disponible. Vos données restent sur cet ordinateur.</p>
              <button type="button" onClick={() => void refresh()} className="mt-7 min-h-11 rounded-lg bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent">Réessayer</button>
            </section>
          </div>
        ) : (
          <>
            <div className="px-10 pt-9 text-xs text-muted">
              Machine locale <code className="ml-2 rounded-md bg-white px-2 py-1 font-mono text-[11px] text-ink" data-testid="machine-id">{view.snapshot.machine.id}</code>
            </div>
            {view.snapshot.projects.length === 0 ? (
              <div className="grid flex-1 place-items-center px-8 pb-20">
                <section className="max-w-md text-center">
                  <div aria-hidden="true" className="mx-auto mb-7 grid size-16 place-items-center rounded-2xl border border-line bg-white shadow-[0_8px_30px_rgba(35,40,39,.04)]">
                    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2.5 6.5h7l2.5 2.5h11.5v11a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2v-14a2 2 0 0 1 2-2h5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight">Aucun projet pour le moment</h2>
                  <p className="mt-3 text-sm leading-6 text-muted">Votre espace est prêt. Les projets que vous ajouterez apparaîtront ici.</p>
                </section>
              </div>
            ) : (
              <ul className="grid gap-3 px-10 py-8">
                {view.snapshot.projects.map((project) => (
                  <li key={project.id} className="rounded-xl border border-line bg-white px-5 py-4 text-sm font-medium">{project.name}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
