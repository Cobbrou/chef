import type { Author, User } from "@chef/domain";
import {
  CommandScope,
  commandScopes,
  pushScopes,
  type ClientKind,
  type Command,
  type CommandRequirement,
  type Push,
} from "@chef/protocol";

export type ConnectionAccess = {
  readonly transport: "unix" | "tcp";
  readonly scopes: ReadonlyArray<CommandScope>;
  readonly deviceId: string | null;
  readonly user: User | null;
  readonly guest: boolean;
  readonly ip: string | null;
  pairingId: string | null;
  client: { readonly kind: ClientKind; readonly version: string } | null;
};

export type RemoteIdentity =
  | { readonly kind: "token"; readonly scopes: ReadonlyArray<CommandScope> }
  | {
      readonly kind: "device";
      readonly deviceId: string;
      readonly scopes: ReadonlyArray<CommandScope>;
      readonly user: User | null;
    }
  | { readonly kind: "pairing"; readonly pairingId: string }
  | { readonly kind: "guest" };

export const localAccess = (): ConnectionAccess => ({
  transport: "unix",
  scopes: ["admin"],
  deviceId: null,
  user: null,
  guest: false,
  pairingId: null,
  ip: null,
  client: null,
});

export function connectionAccess(identity: RemoteIdentity, ip: string | null): ConnectionAccess {
  return {
    ip,
    transport: "tcp",
    scopes: identity.kind === "token" || identity.kind === "device" ? identity.scopes : [],
    deviceId: identity.kind === "device" ? identity.deviceId : null,
    user: identity.kind === "device" ? identity.user : null,
    guest: identity.kind === "guest",
    pairingId: identity.kind === "pairing" ? identity.pairingId : null,
    client: null,
  };
}

export function authorOf(access: ConnectionAccess): Author | undefined {
  return access.user
    ? { type: "person", personId: access.user.id, name: access.user.name }
    : undefined;
}

export function roleScopes(role: User["role"]): ReadonlyArray<CommandScope> {
  return role === "admin"
    ? CommandScope.literals
    : CommandScope.literals.filter((scope) => scope !== "admin");
}

export function granted(access: ConnectionAccess, requirement: CommandRequirement): boolean {
  if (requirement === "pairing") return access.pairingId !== null;
  if (requirement === "sign-in") return access.guest;

  return access.scopes.includes("admin") || access.scopes.includes(requirement);
}

export function commandAllowed(access: ConnectionAccess, command: Command): boolean {
  return granted(access, commandScopes[command.type]);
}

export function pushAllowed(access: ConnectionAccess, push: Push): boolean {
  if (access.transport === "tcp" && access.client === null) return false;

  return granted(access, pushScopes[push.type]);
}
