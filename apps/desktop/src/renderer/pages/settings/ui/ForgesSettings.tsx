import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconCircleDotted } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleDotted";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { IconStar } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconStar";
import type { ForgeHost, ForgeProvider, ForgeStatus } from "@chef/domain";
import type { SnapshotCommand } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { Switch } from "@chef/ui/components/switch";
import { Toggle } from "@chef/ui/components/toggle";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { RepositoryIcon } from "../../../entities/repository";
import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

const forges = [
  { provider: "github", title: "GitHub", cli: "gh" },
  { provider: "gitlab", title: "GitLab", cli: "glab" },
] as const;

/** A forge CLI's report, or why it couldn't be asked. */
type StatusLoad = ForgeStatus | { cli: "failed"; message: string };

const defaultChoices = [
  { value: null, label: "Automatic" },
  { value: "github", label: "GitHub" },
  { value: "gitlab", label: "GitLab" },
] as const;

const code = (text: string) => <code className="rounded bg-muted px-1 font-mono">{text}</code>;

export function ForgesSettings() {
  const { view } = useDesktopState();
  const [statuses, setStatuses] = useState<Partial<Record<ForgeProvider, StatusLoad>>>({});
  const generation = useRef(0);

  // Each CLI answers on its own: gh in about a second, glab after checking every host.
  const refresh = useCallback(() => {
    const request = ++generation.current;
    setStatuses({});

    for (const { provider } of forges)
      void desktop.forgeStatus(provider).then(
        (status) => {
          if (request === generation.current)
            setStatuses((current) => ({ ...current, [provider]: status }));
        },
        (failure) => {
          if (request === generation.current)
            setStatuses((current) => ({
              ...current,
              [provider]: { cli: "failed", message: userMessage(failure) },
            }));
        },
      );
  }, []);

  useEffect(() => {
    refresh();

    return () => {
      generation.current++;
    };
  }, [refresh]);

  if (view.status !== "ready") return null;
  const { defaultForge, disabledForgeHosts } = view.snapshot;
  const checking = forges.some(({ provider }) => statuses[provider] === undefined);

  async function save(command: SnapshotCommand) {
    try {
      await desktop.request(command);
    } catch (failure) {
      toast.error(userMessage(failure));
    }
  }

  return (
    <SettingsPage
      title="Forges"
      description="Chef browses the hosts you signed in to with gh and glab. It reuses their sign-in and never stores a token."
      actions={
        <Button type="button" variant="outline" size="sm" disabled={checking} onClick={refresh}>
          <IconArrowRotateClockwise aria-hidden="true" />
          Refresh forges
        </Button>
      }
    >
      <SettingsSection title="Default">
        <div className={settingsCard}>
          <SettingsRow
            icon={<IconStar />}
            title="Default forge"
            description="Where the repository picker opens. Automatic picks the first installed CLI."
          >
            <div
              role="group"
              aria-label="Default forge"
              className="flex shrink-0 gap-0.5 rounded-lg border bg-background p-0.5"
            >
              {defaultChoices.map(({ value, label }) => (
                <Toggle
                  key={label}
                  size="sm"
                  pressed={defaultForge === value}
                  disabled={value !== null && statuses[value]?.cli === "missing"}
                  onPressedChange={() => {
                    if (defaultForge !== value)
                      void save({ type: "set-default-forge", provider: value });
                  }}
                >
                  {label}
                </Toggle>
              ))}
            </div>
          </SettingsRow>
        </div>
      </SettingsSection>

      {forges.map((forge) => (
        <ForgeSection
          key={forge.provider}
          {...forge}
          status={statuses[forge.provider]}
          disabled={disabledForgeHosts}
          onEnabledChange={(host, enabled) =>
            void save({ type: "set-forge-host-enabled", host, enabled })
          }
        />
      ))}
    </SettingsPage>
  );
}

function ForgeSection({
  provider,
  title,
  cli,
  status,
  disabled,
  onEnabledChange,
}: {
  provider: ForgeProvider;
  title: string;
  cli: string;
  status: StatusLoad | undefined;
  disabled: ReadonlyArray<ForgeHost>;
  onEnabledChange(host: ForgeHost, enabled: boolean): void;
}) {
  const notice = (icon: ReactNode, heading: string, description: ReactNode) => (
    <SettingsRow icon={icon} title={heading} description={description} />
  );

  return (
    <SettingsSection
      title={title}
      description={`Hosts signed in with ${cli}. Turn one off to leave it out of the repository picker.`}
    >
      <div className={settingsCard}>
        {status === undefined && (
          <div role="status">
            {notice(<Spinner />, `Checking ${cli}…`, "Reading the hosts you signed in to.")}
          </div>
        )}

        {status?.cli === "missing" &&
          notice(
            <IconCircleDotted />,
            `${cli} isn’t installed`,
            <>
              Install the {title} CLI, sign in with {code(`${cli} auth login`)}, then refresh.
            </>,
          )}

        {(status?.cli === "unavailable" || status?.cli === "failed") &&
          notice(
            <IconExclamationTriangle />,
            `Couldn’t read your ${cli} sign-ins`,
            status.cli === "failed" ? status.message : `Update ${cli}, then refresh.`,
          )}

        {status?.cli === "installed" &&
          status.signIns.length === 0 &&
          notice(
            <IconCircleDotted />,
            "Not signed in",
            <>Sign in with {code(`${cli} auth login`)} in a terminal, then refresh.</>,
          )}

        {status?.cli === "installed" && status.signIns.length > 0 && (
          <ul aria-label={`${title} hosts`} className="divide-y">
            {status.signIns.map(({ hostname, login }) => {
              const enabled = !disabled.some(
                (host) => host.provider === provider && host.hostname === hostname,
              );

              return (
                <li key={hostname}>
                  <SettingsRow
                    icon={<RepositoryIcon repository={{ provider, avatarUrl: null }} />}
                    title={hostname}
                    description={
                      login ? (
                        `Signed in as ${login}`
                      ) : (
                        <>
                          Couldn’t verify this sign-in. Run{" "}
                          {code(`${cli} auth login --hostname ${hostname}`)}.
                        </>
                      )
                    }
                  >
                    <Switch
                      aria-label={`Browse ${hostname}`}
                      checked={enabled}
                      onCheckedChange={(checked) =>
                        onEnabledChange({ provider, hostname }, checked)
                      }
                    />
                  </SettingsRow>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SettingsSection>
  );
}
