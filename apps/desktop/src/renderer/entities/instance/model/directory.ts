// SAFETY: preview stand-in for the user directory a self-hosted daemon will own (#302). Every rule a daemon must enforce lives here, not in the screens: admins only, one membership per email, never zero admins, never evict yourself.

export type MemberRole = "admin" | "member";

export const memberRoles: ReadonlyArray<{ value: MemberRole; label: string }> = [
  { value: "admin", label: "Admin" },
  { value: "member", label: "Member" },
];

export type Member = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  joinedAt: string;
};

export type Invite = { id: string; email: string; role: MemberRole; invitedAt: string };

export type Directory = { members: ReadonlyArray<Member>; invites: ReadonlyArray<Invite> };

export const emptyDirectory: Directory = { members: [], invites: [] };

export type DirectoryResult<Failure extends string> =
  | { ok: true; directory: Directory }
  | { ok: false; reason: Failure };

const sameEmail = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

export const memberByEmail = (directory: Directory, email: string) =>
  directory.members.find((member) => sameEmail(member.email, email));

const adminCount = (directory: Directory) =>
  directory.members.filter((member) => member.role === "admin").length;

const isAdmin = (directory: Directory, actorEmail: string) =>
  memberByEmail(directory, actorEmail)?.role === "admin";

const now = () => new Date().toISOString();

// SAFETY: the first account on an empty instance becomes its admin, and a pending invite fixes the role of the account created for its email.
function admit(directory: Directory, name: string, email: string): Directory {
  const invite = directory.invites.find((entry) => sameEmail(entry.email, email));
  const role: MemberRole = directory.members.length === 0 ? "admin" : (invite?.role ?? "member");

  return {
    members: [
      ...directory.members,
      { id: crypto.randomUUID(), name, email, role, joinedAt: now() },
    ],
    invites: directory.invites.filter((entry) => entry !== invite),
  };
}

export function signUp(
  directory: Directory,
  name: string,
  email: string,
  open: boolean,
): DirectoryResult<"exists" | "closed"> {
  if (memberByEmail(directory, email)) return { ok: false, reason: "exists" };
  const invited = directory.invites.some((entry) => sameEmail(entry.email, email));

  if (!open && !invited && directory.members.length > 0) return { ok: false, reason: "closed" };

  return { ok: true, directory: admit(directory, name, email) };
}

export function signIn(
  directory: Directory,
  email: string,
): DirectoryResult<"unknown"> & { member?: Member } {
  const existing = memberByEmail(directory, email);

  if (existing) return { ok: true, directory, member: existing };
  if (directory.members.length > 0) return { ok: false, reason: "unknown" };
  const next = admit(directory, email.split("@")[0] ?? email, email);

  return { ok: true, directory: next, member: memberByEmail(next, email) };
}

export function invite(
  directory: Directory,
  actorEmail: string,
  email: string,
  role: MemberRole,
): DirectoryResult<"forbidden" | "member" | "invited"> {
  if (!isAdmin(directory, actorEmail)) return { ok: false, reason: "forbidden" };
  if (memberByEmail(directory, email)) return { ok: false, reason: "member" };
  if (directory.invites.some((entry) => sameEmail(entry.email, email)))
    return { ok: false, reason: "invited" };

  return {
    ok: true,
    directory: {
      ...directory,
      invites: [...directory.invites, { id: crypto.randomUUID(), email, role, invitedAt: now() }],
    },
  };
}

export function revokeInvite(
  directory: Directory,
  actorEmail: string,
  inviteId: string,
): DirectoryResult<"forbidden"> {
  if (!isAdmin(directory, actorEmail)) return { ok: false, reason: "forbidden" };

  return {
    ok: true,
    directory: {
      ...directory,
      invites: directory.invites.filter((entry) => entry.id !== inviteId),
    },
  };
}

export function changeRole(
  directory: Directory,
  actorEmail: string,
  memberId: string,
  role: MemberRole,
): DirectoryResult<"forbidden" | "last-admin"> {
  if (!isAdmin(directory, actorEmail)) return { ok: false, reason: "forbidden" };
  const target = directory.members.find((member) => member.id === memberId);

  if (target?.role === "admin" && role !== "admin" && adminCount(directory) === 1)
    return { ok: false, reason: "last-admin" };

  return {
    ok: true,
    directory: {
      ...directory,
      members: directory.members.map((member) =>
        member.id === memberId ? { ...member, role } : member,
      ),
    },
  };
}

export function evict(
  directory: Directory,
  actorEmail: string,
  memberId: string,
): DirectoryResult<"forbidden" | "self"> {
  if (!isAdmin(directory, actorEmail)) return { ok: false, reason: "forbidden" };
  const target = directory.members.find((member) => member.id === memberId);

  if (!target || sameEmail(target.email, actorEmail)) return { ok: false, reason: "self" };

  return {
    ok: true,
    directory: {
      ...directory,
      members: directory.members.filter((member) => member.id !== memberId),
    },
  };
}

export function renameMember(
  directory: Directory,
  email: string,
  next: Member["name"],
  nextEmail: string,
): Directory {
  return {
    ...directory,
    members: directory.members.map((member) =>
      sameEmail(member.email, email) ? { ...member, name: next, email: nextEmail } : member,
    ),
  };
}
