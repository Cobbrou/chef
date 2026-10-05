import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconCircleDotted } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleDotted";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import type { ForgeHost, ForgeProvider, LocalTool } from "@chef/domain";
import type { SnapshotCommand } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { Switch } from "@chef/ui/components/switch";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";

import { RepositoryIcon } from "../../../entities/repository";
import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { useEnvironmentStore, type ForgeStatusLoad } from "../../../shared/model";
import { ToolStatusBadge, ToolStatusIcon } from "../lib/tools";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

const forges = [
  { provider: "github", title: "GitHub", cli: "gh" },
  { provider: "gitlab", title: "GitLab", cli: "glab" },
  { provider: "gitea", title: "Gitea / Codeberg", cli: "tea" },
  { provider: "forgejo", title: "Forgejo", cli: "fj" },
] as const;

const code = (text: string) => <code className="rounded bg-muted px-1 font-mono">{text}</code>;

export function ForgesSettings() {
  const { view } = useDesktopState();
  const statuses = useEnvironmentStore((state) => state.forgeStatuses);
  const tools = useEnvironmentStore((state) => state.tools);
  const toolsLoading = useEnvironmentStore((state) => state.toolsLoading);
  const loadForges = useEnvironmentStore((state) => state.loadForges);
  const loadTools = useEnvironmentStore((state) => state.loadTools);
  const refreshForges = useEnvironmentStore((state) => state.refreshForges);
  const refreshTools = useEnvironmentStore((state) => state.refreshTools);

  useEffect(() => {
    loadForges();
    loadTools();
  }, [loadForges, loadTools]);

  if (view.status !== "ready") return null;
  const { disabledForgeHosts } = view.snapshot;
  const checking = forges.some(({ provider }) => statuses[provider] === undefined) || toolsLoading;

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
      description="Browse hosts signed in with gh, glab, tea or fj. Chef reuses their sign-in and never stores a token."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={() => {
            refreshForges();
            refreshTools();
          }}
        >
          <IconArrowRotateClockwise aria-hidden="true" />
          Refresh forges
        </Button>
      }
    >
      {forges.map((forge) => (
        <ForgeSection
          key={forge.provider}
          {...forge}
          status={statuses[forge.provider]}
          tool={tools?.find((entry) => entry.id === forge.cli)}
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
  tool,
  disabled,
  onEnabledChange,
}: {
  provider: ForgeProvider;
  title: string;
  cli: string;
  status: ForgeStatusLoad | undefined;
  /** The CLI's install report; undefined until the tool probe answers. */
  tool: LocalTool | undefined;
  disabled: ReadonlyArray<ForgeHost>;
  onEnabledChange(host: ForgeHost, enabled: boolean): void;
}) {
  const notice = (icon: ReactNode, heading: string, description: ReactNode) => (
    <SettingsRow icon={icon} title={heading} description={description} />
  );

  const signIn = code(provider === "gitea" ? "tea login add" : `${cli} auth login`);

  return (
    <SettingsSection
      title={title}
      description={`Hosts signed in with ${cli}. Turn one off to leave it out of the repository picker.`}
    >
      <div className={settingsCard}>
        {tool !== undefined && (
          <SettingsRow
            icon={<ToolStatusIcon status={tool.status} />}
            title={<span className="font-mono">{cli}</span>}
            description={
              tool.status === "installed" ? (
                (tool.version ?? `${cli} is installed.`)
              ) : tool.status === "missing" ? (
                <>
                  {cli} isn’t installed. Install the {title} CLI, sign in with {signIn}, then
                  refresh.
                </>
              ) : (
                `${cli} was found but didn’t answer its version command.`
              )
            }
          >
            <ToolStatusBadge status={tool.status} />
          </SettingsRow>
        )}

        {status === undefined && (
          <div role="status">
            {notice(<Spinner />, `Checking ${cli}…`, "Reading the hosts you signed in to.")}
          </div>
        )}

        {/* Explains the section when the tool probe hasn't answered. */}
        {status?.cli === "missing" &&
          tool === undefined &&
          notice(
            <IconCircleDotted />,
            `${cli} isn’t installed`,
            <>
              Install the {title} CLI, sign in with {signIn}, then refresh.
            </>,
          )}

        {(status?.cli === "unavailable" || status?.cli === "failed") &&
          notice(
            <IconExclamationTriangle />,
            `Couldn’t read your ${cli} sign-ins`,
            status.cli === "failed"
              ? status.message
              : `Check your CLI configuration or update ${cli}, then refresh.`,
          )}

        {status?.cli === "installed" &&
          status.signIns.length === 0 &&
          notice(
            <IconCircleDotted />,
            "Not signed in",
            <>Sign in with {signIn} in a terminal, then refresh.</>,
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
                          {provider === "gitea"
                            ? signIn
                            : provider === "forgejo"
                              ? code(`fj --host ${hostname} auth login`)
                              : code(`${cli} auth login --hostname ${hostname}`)}
                          .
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
