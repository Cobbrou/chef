import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// SAFETY: this is a renderer-only preview of #302's instance UI. The desktop app still talks to its own local daemon; remote instances and accounts are stored here until the daemon grows accounts and remote connections.

export type InstanceAccount = { name: string; email: string };

export type RemoteInstance = {
  id: string;
  name: string;
  address: string;
  account: InstanceAccount | null;
};

export const localInstanceId = "local";

type InstancesState = {
  remotes: ReadonlyArray<RemoteInstance>;
  activeId: string;
  localProfile: InstanceAccount;
  join(name: string, address: string): string;
  switchTo(id: string): void;
  signIn(id: string, account: InstanceAccount): void;
  signOut(id: string): void;
  leave(id: string): void;
  updateProfile(id: string, profile: InstanceAccount): void;
};

const withAccount = (
  remotes: ReadonlyArray<RemoteInstance>,
  id: string,
  account: InstanceAccount | null,
) => remotes.map((instance) => (instance.id === id ? { ...instance, account } : instance));

export const useInstanceStore = create<InstancesState>()(
  persist(
    (set) => ({
      remotes: [],
      activeId: localInstanceId,
      localProfile: { name: "", email: "" },
      join: (name, address) => {
        const id = crypto.randomUUID();
        set((state) => ({
          remotes: [...state.remotes, { id, name, address, account: null }],
          activeId: id,
        }));

        return id;
      },
      switchTo: (id) => set({ activeId: id }),
      signIn: (id, account) =>
        set((state) => ({ remotes: withAccount(state.remotes, id, account) })),
      signOut: (id) => set((state) => ({ remotes: withAccount(state.remotes, id, null) })),
      leave: (id) =>
        set((state) => ({
          remotes: state.remotes.filter((instance) => instance.id !== id),
          activeId: state.activeId === id ? localInstanceId : state.activeId,
        })),
      updateProfile: (id, profile) =>
        set((state) =>
          id === localInstanceId
            ? { localProfile: profile }
            : { remotes: withAccount(state.remotes, id, profile) },
        ),
    }),
    { name: "chef-instances", storage: createJSONStorage(() => localStorage) },
  ),
);

export const useActiveRemote = () =>
  useInstanceStore((state) => state.remotes.find((instance) => instance.id === state.activeId));
