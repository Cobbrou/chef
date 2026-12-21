import type { MarketplaceCatalog, PiExtensionCatalog, SkillCatalog } from "@chef/domain";
import type { MarketplaceCommand } from "@chef/protocol";
import { create } from "zustand";

import { desktop, userMessage } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import type { ChangeSkills } from "../lib/skills";

export type Resource<Value> =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly value: Value };

type MarketplaceState = {
  readonly catalog: Resource<MarketplaceCatalog>;
  readonly skills: Resource<SkillCatalog>;
  readonly plugins: Resource<PiExtensionCatalog>;
  readonly running: ReadonlySet<string>;
  readonly query: string;
  searched(query: string): void;
  refreshCatalog(): void;
  refreshSkills(): void;
  refreshPlugins(): void;
  change(
    command: Exclude<MarketplaceCommand, { type: "marketplace" | "read-marketplace-file" }>,
  ): Promise<void>;
  changeSkills: ChangeSkills;
  changePlugins(work: () => Promise<PiExtensionCatalog>): Promise<void>;
  track(key: string, work: () => Promise<void>): Promise<void>;
};

export const ready = <Value>(resource: Resource<Value>): Value | undefined =>
  resource.status === "ready" ? resource.value : undefined;

export const useMarketplaceStore = create<MarketplaceState>()((set, get) => {
  const failed = (cause: unknown) => ({ status: "error" as const, message: userMessage(cause) });
  const loaded = <Value>(value: Value) => ({ status: "ready" as const, value });

  return {
    catalog: { status: "loading" },
    skills: { status: "loading" },
    plugins: { status: "loading" },
    running: new Set(),
    query: "",

    searched: (query) => set({ query }),

    refreshCatalog: () =>
      void desktop.marketplace().then(
        (catalog) => set({ catalog: loaded(catalog) }),
        (cause: unknown) => set({ catalog: failed(cause) }),
      ),

    refreshSkills: () =>
      void desktop.skillCatalog().then(
        (skills) => set({ skills: loaded(skills) }),
        (cause: unknown) => set({ skills: failed(cause) }),
      ),

    refreshPlugins: () =>
      void desktop.piExtensionCatalog().then(
        (plugins) => set({ plugins: loaded(plugins) }),
        (cause: unknown) => set({ plugins: failed(cause) }),
      ),

    async change(command) {
      try {
        set({ catalog: loaded(await desktop.changeMarketplace(command)) });
      } catch (cause) {
        get().refreshCatalog();

        throw cause;
      } finally {
        get().refreshSkills();
      }
    },

    async changeSkills(command) {
      const skills = await desktop.changeSkills(command);

      set({ skills: loaded(skills) });

      return skills;
    },

    async changePlugins(work) {
      try {
        set({ plugins: loaded(await work()) });
      } catch (cause) {
        get().refreshPlugins();

        throw cause;
      }

      const environment = useEnvironmentStore.getState();

      for (const id of Object.keys(environment.accountModels)) environment.refreshAccountModels(id);

      for (const id of Object.keys(environment.accountProviders))
        environment.refreshAccountProviders(id);
    },

    async track(key, work) {
      set(({ running }) => ({ running: new Set([...running, key]) }));

      try {
        await work();
      } finally {
        set(({ running }) => ({ running: new Set([...running].filter((item) => item !== key)) }));
      }
    },
  };
});
