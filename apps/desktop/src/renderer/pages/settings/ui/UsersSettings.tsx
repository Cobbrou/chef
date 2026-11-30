import { IconDotGrid1x3Horizontal } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconDotGrid1x3Horizontal";
import { IconUserAdd } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconUserAdd";
import { IconUserRemove } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconUserRemove";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@chef/ui/components/alert-dialog";
import { Avatar, AvatarFallback } from "@chef/ui/components/avatar";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@chef/ui/components/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import {
  initials,
  memberByEmail,
  memberRoles,
  useActiveRemote,
  useDirectory,
  useInstanceStore,
  type Member,
  type MemberRole,
  type RemoteInstance,
} from "../../../entities/instance";
import { CommandError } from "./CommandError";
import { InviteUserDialog } from "./InviteUserDialog";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const roleLabel = (role: MemberRole) => (role === "admin" ? "Admin" : "Member");

function RemoveUserDialog({
  member,
  instanceName,
  onConfirm,
  onOpenChange,
}: {
  member: Member | null;
  instanceName: string;
  onConfirm(member: Member): void;
  onOpenChange(open: boolean): void;
}) {
  return (
    <AlertDialog open={member !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <IconUserRemove className="text-destructive" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            Remove {member?.name} from {instanceName}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            They lose access right away and can’t sign in again unless they’re invited or sign-up is
            open.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button type="button" variant="destructive" onClick={() => member && onConfirm(member)}>
            Remove {member?.name}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function MemberRow({
  member,
  self,
  manage,
  onRoleChange,
  onRemove,
}: {
  member: Member;
  self: boolean;
  manage: boolean;
  onRoleChange(role: MemberRole): void;
  onRemove(): void;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 px-4 py-3">
      <Avatar>
        <AvatarFallback>{initials(member.name || member.email)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{member.name}</span>
          {self && <Badge variant="secondary">You</Badge>}
        </div>
        <div className="mt-0.5 truncate text-xs text-muted-foreground">
          {member.email} · Joined {day.format(new Date(member.joinedAt))}
        </div>
      </div>
      {manage ? (
        <Select
          items={memberRoles}
          value={member.role}
          onValueChange={(value) => value && onRoleChange(value)}
        >
          <SelectTrigger size="sm" className="w-28" aria-label={`Role of ${member.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {memberRoles.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Badge variant="outline">{roleLabel(member.role)}</Badge>
      )}
      {manage &&
        (self ? (
          <span aria-hidden="true" className="w-7" />
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Actions for ${member.name}`}
                />
              }
            >
              <IconDotGrid1x3Horizontal aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <IconUserRemove aria-hidden="true" />
                Remove from instance…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ))}
    </li>
  );
}

function InstanceUsers({ instance }: { instance: RemoteInstance }) {
  const directory = useDirectory(instance.id);
  const changeRole = useInstanceStore((state) => state.changeRole);
  const evict = useInstanceStore((state) => state.evict);
  const revokeInvite = useInstanceStore((state) => state.revokeInvite);
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selfEmail = instance.account?.email ?? "";
  const admin = memberByEmail(directory, selfEmail)?.role === "admin";

  const updateRole = (member: Member, role: MemberRole) => {
    const result = changeRole(instance.id, member.id, role);

    setError(
      result.ok
        ? null
        : result.reason === "last-admin"
          ? `${member.name} is the only admin. Make someone else an admin first.`
          : "Only admins can change roles.",
    );
  };

  return (
    <SettingsPage
      eyebrow="Account"
      title="Users"
      description={
        <>
          People who can sign in to{" "}
          <span className="font-medium text-foreground">{instance.name}</span>.
        </>
      }
    >
      <SettingsSection
        title={`Users (${directory.members.length})`}
        description={
          admin
            ? "Pick a role to change it. Removing someone ends their access right away."
            : "Only admins can invite, change roles or remove users."
        }
        action={
          admin && (
            <Button type="button" onClick={() => setInviting(true)}>
              <IconUserAdd data-icon="inline-start" aria-hidden="true" />
              Invite user
            </Button>
          )
        }
      >
        {error && <CommandError message={error} />}
        <ul aria-label="Users" className={settingsCard}>
          {directory.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              self={member.email.toLowerCase() === selfEmail.toLowerCase()}
              manage={admin}
              onRoleChange={(role) => updateRole(member, role)}
              onRemove={() => setRemoving(member)}
            />
          ))}
        </ul>
      </SettingsSection>
      {directory.invites.length > 0 && (
        <SettingsSection
          title={`Pending invites (${directory.invites.length})`}
          description="An invite turns into a user when that email creates an account."
        >
          <ul aria-label="Pending invites" className={settingsCard}>
            {directory.invites.map((invite) => (
              <li key={invite.id}>
                <SettingsRow
                  icon={<IconUserAdd />}
                  title={invite.email}
                  description={`${roleLabel(invite.role)} · Invited ${day.format(new Date(invite.invitedAt))}`}
                >
                  {admin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Revoke invite for ${invite.email}`}
                      onClick={() => revokeInvite(instance.id, invite.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </SettingsRow>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
      <InviteUserDialog
        key={inviting ? "open" : "closed"}
        instanceId={instance.id}
        instanceName={instance.name}
        open={inviting}
        onOpenChange={setInviting}
      />
      <RemoveUserDialog
        member={removing}
        instanceName={instance.name}
        onOpenChange={(open) => !open && setRemoving(null)}
        onConfirm={(member) => {
          const result = evict(instance.id, member.id);

          setError(result.ok ? null : "You can’t remove yourself.");
          setRemoving(null);
        }}
      />
    </SettingsPage>
  );
}

export function UsersSettings() {
  const remote = useActiveRemote();

  if (remote?.account) return <InstanceUsers instance={remote} />;

  return (
    <SettingsPage
      eyebrow="Account"
      title="Users"
      description="This computer has no user accounts. Switch to an instance you joined to see and manage its users."
    >
      <div>
        <Button render={<Link to="/settings/instances" />}>Go to instances</Button>
      </div>
    </SettingsPage>
  );
}
