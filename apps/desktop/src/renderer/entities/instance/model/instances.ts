import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import * as directories from "./directory";
import type { Directory, DirectoryResult, MemberRole } from "./directory";

// SAFETY: this is a renderer-only preview of #302's instance UI. The desktop app still talks to its own local daemon; remote instances, accounts and their user directories are stored here until the daemon grows accounts and remote connections.

export type InstanceAccount = { name: string; email: string };

export type RemoteInstance = {
  id: string;
  name: string;
  address: string;
  account: InstanceAccount | null;
};

export const localInstanceId = "local";

type Outcome<Failure extends string> = { ok: true } | { ok: false; reason: Failure };

type InstancesState = {
  remotes: ReadonlyArray<RemoteInstance>;
  activeId: string;
  localProfile: InstanceAccount;
  directories: Readonly<Record<string, Directory>>;
  join(name: string, address: string): string;
  switchTo(id: string): void;
  signIn(id: string, email: string): Outcome<"unknown">;
  signUp(id: string, account: InstanceAccount, open: boolean): Outcome<"exists" | "closed">;
  signOut(id: string): void;
  leave(id: string): void;
  updateProfile(id: string, profile: InstanceAccount): void;
  invite(id: string, email: string, role: MemberRole): Outcome<"forbidden" | "member" | "invited">;
  revokeInvite(id: string, inviteId: string): Outcome<"forbidden">;
  changeRole(id: string, memberId: string, role: MemberRole): Outcome<"forbidden" | "last-admin">;
  evict(id: string, memberId: string): Outcome<"forbidden" | "self">;
};

const withAccount = (
  remotes: ReadonlyArray<RemoteInstance>,
  id: string,
  account: InstanceAccount | null,
) => remotes.map((instance) => (instance.id === id ? { ...instance, account } : instance));

export const useInstanceStore = create<InstancesState>()(
  persist(
    (set, get) => {
      const directoryOf = (id: string) => get().directories[id] ?? directories.emptyDirectory;
      const actorOf = (id: string) =>
        get().remotes.find((instance) => instance.id === id)?.account?.email ?? "";

      const apply = <Failure extends string>(
        id: string,
        result: DirectoryResult<Failure>,
        account?: InstanceAccount,
      ): Outcome<Failure> => {
        if (!result.ok) return result;
        set((state) => ({
          directories: { ...state.directories, [id]: result.directory },
          remotes: account ? withAccount(state.remotes, id, account) : state.remotes,
        }));

        return { ok: true };
      };

      return {
        remotes: [],
        activeId: localInstanceId,
        localProfile: { name: "", email: "" },
        directories: {},
        join: (name, address) => {
          const id = crypto.randomUUID();
          set((state) => ({
            remotes: [...state.remotes, { id, name, address, account: null }],
            activeId: id,
          }));

          return id;
        },
        switchTo: (id) => set({ activeId: id }),
        signIn: (id, email) => {
          const result = directories.signIn(directoryOf(id), email);

          return apply(
            id,
            result,
            result.member && { name: result.member.name, email: result.member.email },
          );
        },
        signUp: (id, account, open) =>
          apply(
            id,
            directories.signUp(directoryOf(id), account.name, account.email, open),
            account,
          ),
        signOut: (id) => set((state) => ({ remotes: withAccount(state.remotes, id, null) })),
        leave: (id) =>
          set((state) => {
            const { [id]: _left, ...kept } = state.directories;

            return {
              remotes: state.remotes.filter((instance) => instance.id !== id),
              activeId: state.activeId === id ? localInstanceId : state.activeId,
              directories: kept,
            };
          }),
        updateProfile: (id, profile) => {
          if (id === localInstanceId) {
            set({ localProfile: profile });

            return;
          }

          const renamed = directories.renameMember(
            directoryOf(id),
            actorOf(id),
            profile.name,
            profile.email,
          );

          apply(id, { ok: true, directory: renamed }, profile);
        },
        invite: (id, email, role) =>
          apply(id, directories.invite(directoryOf(id), actorOf(id), email, role)),
        revokeInvite: (id, inviteId) =>
          apply(id, directories.revokeInvite(directoryOf(id), actorOf(id), inviteId)),
        changeRole: (id, memberId, role) =>
          apply(id, directories.changeRole(directoryOf(id), actorOf(id), memberId, role)),
        evict: (id, memberId) =>
          apply(id, directories.evict(directoryOf(id), actorOf(id), memberId)),
      };
    },
    { name: "chef-instances", storage: createJSONStorage(() => localStorage) },
  ),
);

export const useActiveRemote = () =>
  useInstanceStore((state) => state.remotes.find((instance) => instance.id === state.activeId));

export const useDirectory = (id: string | undefined) =>
  useInstanceStore((state) =>
    id ? (state.directories[id] ?? directories.emptyDirectory) : directories.emptyDirectory,
  );
