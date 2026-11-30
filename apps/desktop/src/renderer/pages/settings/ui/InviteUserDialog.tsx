import { Button } from "@chef/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { useState, type FormEvent } from "react";

import { memberRoles, useInstanceStore, type MemberRole } from "../../../entities/instance";

const inviteErrors = {
  forbidden: "Only admins can invite users.",
  member: "This person is already a user of this instance.",
  invited: "This email already has a pending invite.",
} as const;

export function InviteUserDialog({
  instanceId,
  instanceName,
  open,
  onOpenChange,
}: {
  instanceId: string;
  instanceName: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const invite = useInstanceStore((state) => state.invite);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();

    if (!/^[^\s@]+@[^\s@]+$/.test(trimmed)) {
      setError("Enter an email like you@example.com.");

      return;
    }

    const result = invite(instanceId, trimmed, role);

    if (!result.ok) {
      setError(inviteErrors[result.reason]);

      return;
    }

    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>Invite a user</DialogTitle>
            <DialogDescription>
              They can create an account on {instanceName} with this email, even when sign-up is
              turned off.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="invite-email">Email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                placeholder="teammate@example.com"
                value={email}
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
              />
              {error && <FieldError>{error}</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-role">Role</FieldLabel>
              <Select
                items={memberRoles}
                value={role}
                onValueChange={(value) => value && setRole(value)}
              >
                <SelectTrigger id="invite-role">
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
              <FieldDescription>Admins can invite, change roles and remove users.</FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit">Send invite</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
