import { IconImac } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconImac";

import { useDesktopState } from "../../../shared/api";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

export function GeneralSettings() {
  const { view } = useDesktopState();

  if (view.status !== "ready") return null;
  return (
    <SettingsPage
      title="General"
      description="This computer and the local service that keeps your work running."
    >
      <SettingsSection
        title="Machine"
        description="Chef runs on this computer. Your projects and threads stay here."
      >
        <div className={settingsCard}>
          <SettingsRow
            icon={<IconImac />}
            title="Machine ID"
            description="Identifies this installation. It stays the same across restarts."
          >
            <code
              data-testid="machine-id"
              className="min-w-0 rounded-md bg-muted px-2 py-1 font-mono text-xs break-all text-muted-foreground"
            >
              {view.snapshot.machine.id}
            </code>
          </SettingsRow>
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}
