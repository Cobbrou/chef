import type { ForgeProvider, ForgeStatus, HarnessStatus, LocalTool } from "@chef/domain";
import { create } from "zustand";

import { desktop, userMessage } from "../api";

/** A forge CLI's report, or why it couldn't be asked. */
export type ForgeStatusLoad = ForgeStatus | { cli: "failed"; message: string };

export const forgeProviders = ["github", "gitlab", "gitea", "forgejo"] as const;

/** A probe older than this is read again, silently, the next time a screen mounts. */
const freshFor = 60_000;

type EnvironmentState = {
  /** Undefined until the first successful probe. */
  tools: ReadonlyArray<LocalTool> | undefined;
  toolsLoading: boolean;
  toolsError: string | undefined;
  harnesses: ReadonlyArray<HarnessStatus> | undefined;
  harnessesLoading: boolean;
  harnessesError: string | undefined;
  loadHarnesses(): void;
  refreshHarnesses(): void;
  /** Undefined entry means "never read" or "being read again on request". */
  forgeStatuses: Partial<Record<ForgeProvider, ForgeStatusLoad>>;
  loadTools(): void;
  refreshTools(): void;
  loadForges(): void;
  refreshForges(): void;
  refreshForge(provider: ForgeProvider): void;
  /** Forgets every probe and re-reads what screens already show; for a daemon reconnect. */
  revalidate(): void;
};

// Bookkeeping that never renders: request generations, read times and in-flight forges.
let toolsRun = 0;
let toolsReadAt: number | undefined;
let harnessesRun = 0;
let harnessesReadAt: number | undefined;
const forgeRun: Record<ForgeProvider, number> = { github: 0, gitlab: 0, gitea: 0, forgejo: 0 };
const forgeReadAt: Partial<Record<ForgeProvider, number>> = {};
const forgePending = new Set<ForgeProvider>();

export const useEnvironmentStore = create<EnvironmentState>()((set, get) => {
  function readTools(force: boolean) {
    if (get().toolsLoading) return;
    if (!force && toolsReadAt !== undefined && Date.now() - toolsReadAt < freshFor) return;
    const run = ++toolsRun;

    // Cached rows stay on screen while they are read again.
    set({ toolsLoading: true, toolsError: undefined });
    void desktop.tools().then(
      (tools) => {
        if (run !== toolsRun) return;
        toolsReadAt = Date.now();
        set({ tools, toolsLoading: false, toolsError: undefined });
      },
      (failure) => {
        // Not cached: a transport failure is retried at the next mount.
        if (run === toolsRun) set({ toolsLoading: false, toolsError: userMessage(failure) });
      },
    );
  }

  function readHarnesses(force: boolean) {
    if (get().harnessesLoading) return;
    if (!force && harnessesReadAt !== undefined && Date.now() - harnessesReadAt < freshFor) return;
    const run = ++harnessesRun;
    set({ harnessesLoading: true, harnessesError: undefined });
    void desktop.harnesses().then(
      (harnesses) => {
        if (run !== harnessesRun) return;
        harnessesReadAt = Date.now();
        set({ harnesses, harnessesLoading: false, harnessesError: undefined });
      },
      (failure) => {
        if (run === harnessesRun)
          set({ harnessesLoading: false, harnessesError: userMessage(failure) });
      },
    );
  }

  function settle(provider: ForgeProvider, run: number, status: ForgeStatusLoad) {
    if (run !== forgeRun[provider]) return;
    forgePending.delete(provider);
    // A missing or unavailable CLI is a real answer; a failed request is asked again.
    forgeReadAt[provider] = status.cli === "failed" ? undefined : Date.now();
    set((state) => ({ forgeStatuses: { ...state.forgeStatuses, [provider]: status } }));
  }

  function readForge(provider: ForgeProvider, force: boolean) {
    const readAt = forgeReadAt[provider];

    if (forgePending.has(provider)) return;
    if (!force && readAt !== undefined && Date.now() - readAt < freshFor) return;
    const run = ++forgeRun[provider];

    forgePending.add(provider);

    // An explicit refresh shows the checking state again; a stale re-read stays invisible.
    if (force)
      set((state) => ({ forgeStatuses: { ...state.forgeStatuses, [provider]: undefined } }));

    void desktop.forgeStatus(provider).then(
      (status) => settle(provider, run, status),
      (failure) => settle(provider, run, { cli: "failed", message: userMessage(failure) }),
    );
  }

  return {
    tools: undefined,
    toolsLoading: false,
    toolsError: undefined,
    harnesses: undefined,
    harnessesLoading: false,
    harnessesError: undefined,
    loadHarnesses: () => readHarnesses(false),
    refreshHarnesses: () => readHarnesses(true),
    forgeStatuses: {},
    loadTools: () => readTools(false),
    refreshTools: () => readTools(true),
    // Each forge answers independently; a slow CLI doesn't hold up the others.
    loadForges: () => {
      for (const provider of forgeProviders) readForge(provider, false);
    },
    refreshForges: () => {
      for (const provider of forgeProviders) readForge(provider, true);
    },
    refreshForge: (provider) => readForge(provider, true),
    revalidate: () => {
      toolsRun++;
      toolsReadAt = undefined;
      harnessesRun++;
      harnessesReadAt = undefined;

      for (const provider of forgeProviders) {
        forgeRun[provider]++;
        delete forgeReadAt[provider];
      }

      forgePending.clear();
      set({ toolsLoading: false, harnessesLoading: false });

      // Only what a screen already loaded is read again.
      if (get().tools !== undefined) readTools(true);
      if (get().harnesses !== undefined) readHarnesses(true);
      for (const provider of forgeProviders)
        if (get().forgeStatuses[provider] !== undefined) readForge(provider, true);
    },
  };
});
