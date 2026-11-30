import { Avatar, AvatarFallback } from "@chef/ui/components/avatar";
import { Button } from "@chef/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { localInstanceId, useActiveRemote, useInstanceStore } from "../../../entities/instance";
import { useDesktopState } from "../../../shared/api";
import { SettingsPage, SettingsSection } from "./SettingsLayout";

const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

export function ProfileSettings() {
  const { view } = useDesktopState();
  const remote = useActiveRemote();
  const localProfile = useInstanceStore((state) => state.localProfile);
  const updateProfile = useInstanceStore((state) => state.updateProfile);
  const signOut = useInstanceStore((state) => state.signOut);
  const navigate = useNavigate();
  const profile = remote ? remote.account : localProfile;
  const [name, setName] = useState(profile?.name ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const [saved, setSaved] = useState(false);

  if (view.status !== "ready" || !profile) return null;
  const instanceName = remote?.name ?? view.snapshot.machine.name;
  const dirty = name.trim() !== profile.name || email.trim() !== profile.email;

  const save = (event: FormEvent) => {
    event.preventDefault();
    updateProfile(remote?.id ?? localInstanceId, { name: name.trim(), email: email.trim() });
    setSaved(true);
  };

  return (
    <SettingsPage
      eyebrow="Account"
      title="Profile"
      description={
        <>
          How you appear on <span className="font-medium text-foreground">{instanceName}</span>.
        </>
      }
    >
      <SettingsSection
        title="Your details"
        description="Other members of this instance see your name."
      >
        <form onSubmit={save} className="flex flex-col gap-6">
          <div className="flex items-center gap-4">
            <Avatar size="lg">
              <AvatarFallback>{initials(name || email)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{name || "No name yet"}</p>
              <p className="truncate text-sm text-muted-foreground">{email || "No email yet"}</p>
            </div>
          </div>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="profile-name">Name</FieldLabel>
              <Input
                id="profile-name"
                autoComplete="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSaved(false);
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="profile-email">Email</FieldLabel>
              <Input
                id="profile-email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setSaved(false);
                }}
              />
            </Field>
          </FieldGroup>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={!dirty}>
              Save changes
            </Button>
            <p role="status" className="text-sm text-muted-foreground">
              {saved && !dirty ? "Saved." : ""}
            </p>
          </div>
        </form>
      </SettingsSection>
      {remote && (
        <SettingsSection
          title="Session"
          description={`Signing out keeps ${remote.name} in your instance menu.`}
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                signOut(remote.id);
                void navigate({
                  to: "/instances/$instanceId/sign-in",
                  params: { instanceId: remote.id },
                });
              }}
            >
              Sign out
            </Button>
          }
        >
          {null}
        </SettingsSection>
      )}
    </SettingsPage>
  );
}
