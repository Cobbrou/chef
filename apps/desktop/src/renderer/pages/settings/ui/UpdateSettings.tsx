import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";

import { desktop, useBusyMissionIds, type AppUpdate } from "../../../shared/api";
import { plural } from "../../../shared/lib/plural";
import { useAppUpdate } from "../../../shared/model";
import { SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

function progress(update: AppUpdate, running: number): string {
  if (update.status === "downloading")
    return `Downloading Chef ${update.version}… ${update.percent}%`;

  if (update.status === "available")
    return update.manual
      ? `Chef ${update.version} is available. Download it, then replace this copy of Chef.`
      : `Chef ${update.version} is available.`;

  if (update.status === "ready")
    return running > 0
      ? `Chef ${update.version} is ready. Restarting stops ${plural(running, "running mission")}.`
      : `Chef ${update.version} is ready. Restart Chef to finish updating.`;

  if (update.status === "checking") return "Checking for updates…";

  return update.status === "idle"
    ? "Chef is up to date."
    : "This build of Chef doesn't update itself.";
}

export function UpdateSettings() {
  const update = useAppUpdate();
  const running = useBusyMissionIds().size;

  if (!update) return null;

  return (
    <SettingsSection title="Updates" description="Chef tells you when a new version is out.">
      <div className={settingsCard}>
        <SettingsRow
          icon={<IconArrowRotateClockwise />}
          title={<span data-testid="app-version">Chef {update.currentVersion}</span>}
          description={
            <span role="status">
              {update.error ? `${update.error} ` : ""}
              {update.error && update.status === "idle" ? "" : progress(update, running)}
            </span>
          }
        >
          {update.status === "available" || update.status === "ready" ? (
            <Button type="button" size="sm" onClick={desktop.applyAppUpdate}>
              {update.status === "ready"
                ? "Restart to update"
                : update.manual
                  ? "Download"
                  : "Update"}
            </Button>
          ) : (
            update.status !== "disabled" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={update.status !== "idle"}
                onClick={desktop.checkForAppUpdate}
              >
                {update.status !== "idle" && <Spinner />}Check for updates
              </Button>
            )
          )}
        </SettingsRow>
      </div>
    </SettingsSection>
  );
}
