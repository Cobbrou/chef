import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { IconAdd } from "@pixilui/icons/react/add";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { localServerId, type ServerInfo, useDesktopState } from "../../../shared/api";
import { CommandError } from "../../../shared/ui/command-error";
import { useServers } from "../model/servers";
import { AddServerDialog } from "./AddServerDialog";
import { ServerRow } from "./ServerRow";
import {
  SettingsCard,
  settingsLinkRow,
  SettingsPage,
  SettingsRow,
  SettingsRowChevron,
  SettingsSection,
} from "./SettingsLayout";

type Adding = { readonly pairAgain: ServerInfo | null };

export function ServersSettings() {
  const load = useServers();
  const { view, servers: views } = useDesktopState();
  const [adding, setAdding] = useState<Adding>({ pairAgain: null });
  const [open, setOpen] = useState(false);
  const local = view.status === "ready" ? view.snapshot : null;
  const machineName = local?.machine.name ?? "This computer";

  const add = (pairAgain: ServerInfo | null) => {
    setAdding({ pairAgain });
    setOpen(true);
  };

  const missionsOn = (id: string): number | null => {
    const snapshot =
      id === localServerId ? local : (views.find(({ info }) => info.id === id)?.snapshot ?? null);

    return snapshot
      ? snapshot.missions.filter((mission) => mission.archivedAt === null).length
      : null;
  };

  return (
    <SettingsPage
      title="Servers"
      description="The computers Chef works on. Their missions share your sidebar."
      actions={
        <Button type="button" onClick={() => add(null)}>
          <IconAdd data-icon="inline-start" aria-hidden="true" />
          Add server
        </Button>
      }
    >
      <div>
        {load.status === "loading" ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner aria-hidden />
            Loading servers…
          </div>
        ) : load.status === "failed" ? (
          <CommandError message={load.message} />
        ) : (
          <SettingsCard render={<ul aria-label="Servers" />}>
            {load.servers.map((server) => (
              <ServerRow
                key={server.id}
                server={server}
                name={server.id === localServerId ? machineName : server.name}
                missions={missionsOn(server.id)}
                onPairAgain={() => add(server)}
              />
            ))}
          </SettingsCard>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          A mission stays on the server it started on. The other settings apply to this computer
          only.
        </p>
      </div>
      <SettingsSection title="Use this computer from elsewhere">
        <SettingsCard>
          <Link to="/settings/devices" className={settingsLinkRow}>
            <SettingsRow
              title="Pair a phone or another computer"
              description={`It can follow and run the missions on ${machineName}.`}
            >
              <SettingsRowChevron />
            </SettingsRow>
          </Link>
        </SettingsCard>
      </SettingsSection>
      <AddServerDialog
        open={open}
        onOpenChange={setOpen}
        pairAgain={adding.pairAgain}
        onAdded={(server) =>
          toast.success(adding.pairAgain ? `${server.name} paired` : `${server.name} added`)
        }
      />
    </SettingsPage>
  );
}
