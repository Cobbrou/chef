import type { AgentCredential } from "@chef/domain";
import { defaultAgentName } from "@chef/domain";
import type { Snapshot } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@chef/ui/components/empty";
import { IconDelete } from "@pixilui/icons/react/delete";
import { IconKey } from "@pixilui/icons/react/key";
import { useState } from "react";

import { desktop, useDesktopState } from "../../../shared/api";
import { ConfirmDialog } from "./ConfirmDialog";
import { SettingsCard, SettingsPage, SettingsRow, SettingsSection } from "./SettingsLayout";

const savedOn = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function holderName({ holderId }: AgentCredential, snapshot: Snapshot): string {
  if (holderId === "all") return "All agents";
  if (holderId === "pi") return `Only ${defaultAgentName}`;

  return `Only ${snapshot.bots.find((bot) => bot.id === holderId)?.name ?? "a deleted agent"}`;
}

function CredentialList({
  label,
  snapshot,
  onDelete,
}: {
  label: string;
  snapshot: Snapshot;
  onDelete(credential: AgentCredential): void;
}) {
  return (
    <SettingsCard render={<ul aria-label={label} />}>
      {(snapshot.credentials ?? []).map((credential) => (
        <li key={credential.id}>
          <SettingsRow
            icon={<IconKey />}
            title={credential.label}
            description={
              <>
                <code className="font-mono">{credential.name}</code> ·{" "}
                {holderName(credential, snapshot)} · Saved{" "}
                {savedOn.format(new Date(credential.updatedAt))}
              </>
            }
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${credential.label}`}
              onClick={() => onDelete(credential)}
            >
              <IconDelete aria-hidden="true" />
            </Button>
          </SettingsRow>
        </li>
      ))}
    </SettingsCard>
  );
}

export function CredentialsSettings() {
  const { view, servers } = useDesktopState();
  const [deleting, setDeleting] = useState<AgentCredential | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (view.status !== "ready") return null;

  const places = [
    { id: "local", name: view.snapshot.machine.name, snapshot: view.snapshot },
    ...servers.flatMap(({ info, snapshot }) =>
      snapshot ? [{ id: info.id, name: info.name, snapshot }] : [],
    ),
  ].filter(({ snapshot }) => snapshot.credentials?.length);

  const remove = (credential: AgentCredential) => {
    setDeleting(credential);
    setConfirming(true);
  };

  return (
    <SettingsPage
      title="Credentials"
      description="API keys, passwords and other secrets you gave your agents. They’re encrypted, and Chef never shows them again."
    >
      {places.length === 0 ? (
        <div className="rounded-lg border border-dashed">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IconKey />
              </EmptyMedia>
              <EmptyTitle>No credentials yet</EmptyTitle>
              <EmptyDescription>
                When an agent needs an API key or a password, it asks you in a secure form. What you
                enter is listed here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : places.length === 1 && places[0]?.id === "local" ? (
        <CredentialList label="Credentials" snapshot={view.snapshot} onDelete={remove} />
      ) : (
        places.map(({ id, name, snapshot }) => (
          <SettingsSection key={id} title={name}>
            <CredentialList
              label={`Credentials on ${name}`}
              snapshot={snapshot}
              onDelete={remove}
            />
          </SettingsSection>
        ))
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${deleting?.label ?? "this credential"}?`}
        description="Agents can’t use it from now on. To cut off access everywhere, also revoke it at the service it belongs to."
        action="Delete"
        destructive
        confirm={async () => {
          if (deleting)
            await desktop.request({ type: "delete-credential", credentialId: deleting.id });
        }}
      />
    </SettingsPage>
  );
}
