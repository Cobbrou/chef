import type { AgentCredential } from "@chef/domain";
import { defaultAgentName } from "@chef/domain";
import type { Snapshot } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@chef/ui/components/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { IconAdd } from "@pixilui/icons/react/add";
import { IconDelete } from "@pixilui/icons/react/delete";
import { IconEdit } from "@pixilui/icons/react/edit";
import { IconKey } from "@pixilui/icons/react/key";
import { useState } from "react";

import { desktop, localServerId, useDesktopState } from "../../../shared/api";
import { ConfirmDialog } from "./ConfirmDialog";
import { CredentialDialog } from "./CredentialDialog";
import { SettingsCard, SettingsPage, SettingsRow, SettingsSection } from "./SettingsLayout";

function CredentialHolders({
  credential: { holderIds },
  snapshot: { bots },
}: {
  credential: AgentCredential;
  snapshot: Snapshot;
}) {
  const names = [{ id: "pi", name: defaultAgentName, archivedAt: null }, ...bots].flatMap(
    ({ id, name, archivedAt }) =>
      holderIds.includes(id) || (holderIds.includes("all") && archivedAt === null) ? [name] : [],
  );

  const [only] = names;
  const text = holderIds.includes("all")
    ? "Shared with all agents"
    : names.length === 1
      ? `Only ${only}`
      : `Shared with ${names.length} agents`;

  if (names.length === 1 && !holderIds.includes("all"))
    return <span className="shrink-0 text-xs text-muted-foreground">{text}</span>;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="shrink-0 rounded-md text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
        }
      >
        {text}
        <span className="sr-only">: {names.join(", ")}</span>
      </TooltipTrigger>
      <TooltipContent>{names.join(", ")}</TooltipContent>
    </Tooltip>
  );
}

function CredentialList({
  label,
  snapshot,
  onEdit,
  onDelete,
}: {
  label: string;
  snapshot: Snapshot;
  onEdit(credential: AgentCredential): void;
  onDelete(credential: AgentCredential): void;
}) {
  return (
    <SettingsCard render={<ul aria-label={label} />}>
      {(snapshot.credentials ?? []).map((credential) => (
        <li key={credential.id}>
          <SettingsRow
            icon={<IconKey />}
            title={credential.label}
            description={<code className="font-mono">{credential.name}</code>}
          >
            <CredentialHolders credential={credential} snapshot={snapshot} />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${credential.label}`}
              onClick={() => onEdit(credential)}
            >
              <IconEdit aria-hidden="true" />
            </Button>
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
  const [editing, setEditing] = useState<AgentCredential | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  if (view.status !== "ready") return null;

  const machines = [
    {
      id: localServerId,
      name: view.snapshot.machine.name,
      snapshot: view.snapshot,
      connected: true,
    },
    ...servers.flatMap(({ info, snapshot }) =>
      snapshot
        ? [{ id: info.id, name: info.name, snapshot, connected: info.status === "connected" }]
        : [],
    ),
  ];

  const places = machines.filter(({ snapshot }) => snapshot.credentials?.length);

  const edit = (credential: AgentCredential | null) => {
    setEditing(credential);
    setFormOpen(true);
  };

  const addButton = (
    <Button type="button" size="sm" onClick={() => edit(null)}>
      <IconAdd aria-hidden="true" />
      Add credential
    </Button>
  );

  const remove = (credential: AgentCredential) => {
    setDeleting(credential);
    setConfirming(true);
  };

  return (
    <SettingsPage
      title="Credentials"
      description="Keys and passwords your agents can use. Encrypted, and never shown again."
      actions={places.length > 0 && addButton}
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
                Add a key or a password for your agents, or wait: they ask you when they need one.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{addButton}</EmptyContent>
          </Empty>
        </div>
      ) : places.length === 1 && places[0]?.id === localServerId ? (
        <CredentialList
          label="Credentials"
          snapshot={view.snapshot}
          onEdit={edit}
          onDelete={remove}
        />
      ) : (
        places.map(({ id, name, snapshot }) => (
          <SettingsSection key={id} title={name}>
            <CredentialList
              label={`Credentials on ${name}`}
              snapshot={snapshot}
              onEdit={edit}
              onDelete={remove}
            />
          </SettingsSection>
        ))
      )}
      <CredentialDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        credential={editing}
        machines={machines}
      />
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
