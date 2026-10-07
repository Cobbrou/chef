import type {
  AgentAccountLogin,
  AgentAccountModels,
  AgentHarnessId,
  AgentAccountStatus,
  ForgeProvider,
  ForgeStatus,
  HarnessId,
  LocalTool,
} from "@chef/domain";
import { create } from "zustand";

import { desktop, userMessage } from "../api";

export type ForgeStatusLoad = ForgeStatus | { cli: "failed"; message: string };

export interface AgentAccountStatusLoad {
  status?: AgentAccountStatus;
  loading: boolean;
  error?: string;
}

export interface AgentAccountLoginLoad {
  login?: AgentAccountLogin;
  pending: "start" | "code" | "cancel" | null;
  error?: string;
}

export interface AgentAccountModelsLoad {
  models?: AgentAccountModels;
  loading: boolean;
  error?: string;
}

export const forgeProviders = ["github", "gitlab", "gitea", "forgejo"] as const;

const freshFor = 60_000;

type EnvironmentState = {
  tools: ReadonlyArray<LocalTool> | undefined;
  toolsLoading: boolean;
  toolsError: string | undefined;
  updatingHarness: HarnessId | undefined;
  updateHarness(id: HarnessId): Promise<void>;
  accountStatuses: Partial<Record<string, AgentAccountStatusLoad>>;
  syncAccounts(ids: readonly string[]): void;
  loadAccounts(): void;
  refreshAccounts(): void;
  accountLogins: Partial<Record<string, AgentAccountLoginLoad>>;
  startLogin(key: string): void;
  startNewLogin(key: `new:${string}`, harnessId: AgentHarnessId, name: string): void;
  submitLoginCode(key: string, code: string): void;
  cancelLogin(key: string): void;
  releaseLogin(key: `new:${string}`): void;
  receiveLogin(login: AgentAccountLogin): void;
  forgeStatuses: Partial<Record<ForgeProvider, ForgeStatusLoad>>;
  loadTools(): void;
  refreshTools(): void;
  accountModels: Partial<Record<string, AgentAccountModelsLoad>>;
  loadAccountModels(agentAccountId: string): void;
  refreshAccountModels(agentAccountId: string): void;
  loadForges(): void;
  refreshForges(): void;
  refreshForge(provider: ForgeProvider): void;
  revalidate(): void;
};

let toolsRun = 0;
let toolsReadAt: number | undefined;
let accountRun = 0;
const accountIds = new Set<string>();
const accountGeneration = new Map<string, number>();
const accountReadAt = new Map<string, number>();
const draftSlots = new Map<string, string>();
const unclaimedLogins = new Map<string, AgentAccountLogin>();
const accountPending = new Set<string>();
const forgeRun: Record<ForgeProvider, number> = { github: 0, gitlab: 0, gitea: 0, forgejo: 0 };
const forgeReadAt: Partial<Record<ForgeProvider, number>> = {};
const forgePending = new Set<ForgeProvider>();
let modelsRun = 0;
const modelsGeneration = new Map<string, number>();
const modelsReadAt = new Map<string, number>();
const modelsPending = new Set<string>();

export const useEnvironmentStore = create<EnvironmentState>()((set, get) => {
  function readTools(force: boolean) {
    if (get().toolsLoading) return;
    if (!force && toolsReadAt !== undefined && Date.now() - toolsReadAt < freshFor) return;
    const run = ++toolsRun;

    set({ toolsLoading: true, toolsError: undefined });
    void desktop.tools().then(
      (tools) => {
        if (run !== toolsRun) return;
        toolsReadAt = Date.now();
        set({ tools, toolsLoading: false, toolsError: undefined });
      },
      (failure) => {
        if (run === toolsRun) set({ toolsLoading: false, toolsError: userMessage(failure) });
      },
    );
  }

  function readAccount(id: string, force: boolean) {
    if (!accountIds.has(id) || accountPending.has(id)) return;
    const readAt = accountReadAt.get(id);

    if (!force && readAt !== undefined && Date.now() - readAt < freshFor) return;
    const run = ++accountRun;

    accountGeneration.set(id, run);
    accountPending.add(id);
    set((state) => ({
      accountStatuses: {
        ...state.accountStatuses,
        [id]: { status: state.accountStatuses[id]?.status, loading: true },
      },
    }));

    void desktop.agentAccountStatus(id).then(
      (status) => {
        if (accountGeneration.get(id) !== run || !accountIds.has(id)) return;
        accountPending.delete(id);
        accountReadAt.set(id, Date.now());
        set((state) => ({
          accountStatuses: { ...state.accountStatuses, [id]: { status, loading: false } },
        }));
      },
      (failure) => {
        if (accountGeneration.get(id) !== run || !accountIds.has(id)) return;
        accountPending.delete(id);
        accountReadAt.delete(id);
        set((state) => ({
          accountStatuses: {
            ...state.accountStatuses,
            [id]: {
              status: state.accountStatuses[id]?.status,
              loading: false,
              error: userMessage(failure),
            },
          },
        }));
      },
    );
  }

  function setLogin(
    key: string,
    update: (current?: AgentAccountLoginLoad) => AgentAccountLoginLoad,
  ) {
    set((state) => ({
      accountLogins: { ...state.accountLogins, [key]: update(state.accountLogins[key]) },
    }));
  }

  function requestLogin(
    key: string,
    pending: NonNullable<AgentAccountLoginLoad["pending"]>,
    command: (agentAccountId: string) => Promise<AgentAccountLogin>,
  ) {
    const current = get().accountLogins[key];
    const agentAccountId = key.startsWith("new:") ? current?.login?.agentAccountId : key;

    if (current?.pending || (pending !== "start" && !agentAccountId)) return;
    setLogin(key, (previous) => ({
      login: pending === "start" ? undefined : previous?.login,
      pending,
    }));

    void command(agentAccountId ?? "").then(
      (reply) => {
        if (pending === "start" && key.startsWith("new:")) {
          draftSlots.set(reply.agentAccountId, key);
          const overtaken = unclaimedLogins.get(reply.agentAccountId);

          unclaimedLogins.delete(reply.agentAccountId);

          if (overtaken) setLogin(key, () => ({ login: overtaken, pending: "start" }));
        }

        setLogin(key, (previous) => ({
          login: pending === "cancel" ? reply : (previous?.login ?? reply),
          pending: pending === "code" && previous?.pending === "code" ? "code" : null,
        }));
      },
      (failure) =>
        setLogin(key, (previous) => ({
          login: previous?.login,
          pending: null,
          error: userMessage(failure),
        })),
    );
  }

  function settle(provider: ForgeProvider, run: number, status: ForgeStatusLoad) {
    if (run !== forgeRun[provider]) return;
    forgePending.delete(provider);
    forgeReadAt[provider] = status.cli === "failed" ? undefined : Date.now();
    set((state) => ({ forgeStatuses: { ...state.forgeStatuses, [provider]: status } }));
  }

  function readForge(provider: ForgeProvider, force: boolean) {
    const readAt = forgeReadAt[provider];

    if (forgePending.has(provider)) return;
    if (!force && readAt !== undefined && Date.now() - readAt < freshFor) return;
    const run = ++forgeRun[provider];

    forgePending.add(provider);

    if (force)
      set((state) => ({ forgeStatuses: { ...state.forgeStatuses, [provider]: undefined } }));

    void desktop.forgeStatus(provider).then(
      (status) => settle(provider, run, status),
      (failure) => settle(provider, run, { cli: "failed", message: userMessage(failure) }),
    );
  }

  function readModels(id: string, force: boolean) {
    if (!accountIds.has(id) || modelsPending.has(id)) return;
    const readAt = modelsReadAt.get(id);

    if (!force && readAt !== undefined && Date.now() - readAt < freshFor) return;
    const run = ++modelsRun;

    modelsGeneration.set(id, run);
    modelsPending.add(id);
    set((state) => ({
      accountModels: {
        ...state.accountModels,
        [id]: { models: state.accountModels[id]?.models, loading: true },
      },
    }));

    const settle = (load: AgentAccountModelsLoad) => {
      if (modelsGeneration.get(id) !== run || !accountIds.has(id)) return;
      modelsPending.delete(id);

      if (load.error === undefined) modelsReadAt.set(id, Date.now());
      else modelsReadAt.delete(id);

      set((state) => ({ accountModels: { ...state.accountModels, [id]: load } }));
    };

    void desktop.agentAccountModels(id).then(
      (models) => settle({ models, loading: false }),
      (failure) =>
        settle({
          models: get().accountModels[id]?.models,
          loading: false,
          error: userMessage(failure),
        }),
    );
  }

  return {
    tools: undefined,
    toolsLoading: false,
    toolsError: undefined,
    updatingHarness: undefined,
    updateHarness: async (id) => {
      if (get().updatingHarness) return;
      set({ updatingHarness: id });

      try {
        const tools = await desktop.updateHarness(id);

        toolsRun++;
        toolsReadAt = Date.now();
        set({ tools, toolsLoading: false, toolsError: undefined });
        get().refreshAccounts();
      } finally {
        set({ updatingHarness: undefined });
      }
    },
    accountStatuses: {},
    syncAccounts: (ids) => {
      if (ids.length === accountIds.size && ids.every((id) => accountIds.has(id))) return;
      const next = new Set(ids);

      for (const id of accountIds) {
        if (next.has(id)) continue;
        accountGeneration.delete(id);
        accountReadAt.delete(id);
        accountPending.delete(id);
        modelsGeneration.delete(id);
        modelsReadAt.delete(id);
        modelsPending.delete(id);
      }

      accountIds.clear();

      for (const id of next) accountIds.add(id);
      set((state) => ({
        accountStatuses: Object.fromEntries(
          Object.entries(state.accountStatuses).filter(([id]) => next.has(id)),
        ),
        accountLogins: Object.fromEntries(
          Object.entries(state.accountLogins).filter(
            ([key]) => next.has(key) || key.startsWith("new:"),
          ),
        ),
        accountModels: Object.fromEntries(
          Object.entries(state.accountModels).filter(([id]) => next.has(id)),
        ),
      }));
    },
    loadAccounts: () => {
      for (const id of accountIds) readAccount(id, false);
    },
    refreshAccounts: () => {
      for (const id of accountIds) readAccount(id, true);
    },
    accountLogins: {},
    startLogin: (key) =>
      requestLogin(key, "start", () =>
        desktop.agentAccountLogin({ type: "start-agent-account-login", agentAccountId: key }),
      ),
    startNewLogin: (key, harnessId, name) =>
      requestLogin(key, "start", () =>
        desktop.agentAccountLogin({ type: "start-new-agent-account-login", harnessId, name }),
      ),
    submitLoginCode: (key, code) =>
      requestLogin(key, "code", (agentAccountId) =>
        desktop.agentAccountLogin({
          type: "submit-agent-account-login-code",
          agentAccountId,
          code,
        }),
      ),
    cancelLogin: (key) =>
      requestLogin(key, "cancel", (agentAccountId) =>
        desktop.agentAccountLogin({ type: "cancel-agent-account-login", agentAccountId }),
      ),
    releaseLogin: (key) => {
      const login = get().accountLogins[key]?.login;

      if (login?.status === "waiting")
        void desktop
          .agentAccountLogin({
            type: "cancel-agent-account-login",
            agentAccountId: login.agentAccountId,
          })
          .catch(() => undefined);

      for (const [id, slot] of draftSlots) if (slot === key) draftSlots.delete(id);
      set((state) => ({
        accountLogins: Object.fromEntries(
          Object.entries(state.accountLogins).filter(([slot]) => slot !== key),
        ),
      }));
    },
    receiveLogin: (login) => {
      const id = login.agentAccountId;
      const key = draftSlots.get(id) ?? (accountIds.has(id) ? id : undefined);

      if (!key) {
        if (login.status === "waiting") unclaimedLogins.set(id, login);
        else unclaimedLogins.delete(id);

        return;
      }

      setLogin(key, (current) => ({
        login,
        pending: login.status === "waiting" ? (current?.pending ?? null) : null,
      }));

      if (login.status !== "waiting" && key !== id) draftSlots.delete(id);
      if (login.status === "completed" && accountIds.has(id)) readAccount(id, true);
    },
    forgeStatuses: {},
    loadTools: () => readTools(false),
    refreshTools: () => readTools(true),
    accountModels: {},
    loadAccountModels: (id) => readModels(id, false),
    refreshAccountModels: (id) => readModels(id, true),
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
      accountGeneration.clear();
      accountReadAt.clear();
      accountPending.clear();
      set({ accountLogins: {} });

      for (const provider of forgeProviders) {
        forgeRun[provider]++;
        delete forgeReadAt[provider];
      }

      forgePending.clear();
      set({ toolsLoading: false });

      modelsGeneration.clear();
      modelsReadAt.clear();
      modelsPending.clear();

      for (const id of accountIds) if (get().accountModels[id] !== undefined) readModels(id, true);

      if (get().tools !== undefined) readTools(true);
      for (const id of accountIds)
        if (get().accountStatuses[id] !== undefined) readAccount(id, true);

      for (const provider of forgeProviders)
        if (get().forgeStatuses[provider] !== undefined) readForge(provider, true);
    },
  };
});
