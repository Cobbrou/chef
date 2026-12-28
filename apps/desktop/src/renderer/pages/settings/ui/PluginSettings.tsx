import { Button } from "@chef/ui/components/button";
import { Link } from "@tanstack/react-router";

import { PluginPart, usePluginHost } from "../../../shared/plugins";
import { SettingsPage, SettingsSection } from "./SettingsLayout";

const pluginsLink = <Link to="/marketplace/plugins" search={{ view: "installed" }} />;

export function PluginSettings({ pluginId }: { pluginId: string }) {
  const sections = usePluginHost((state) => state.additions.sections.settings).filter(
    (section) => section.pluginId === pluginId,
  );

  const safeMode = usePluginHost((state) => state.safeMode);
  const [first] = sections;

  if (!first)
    return (
      <SettingsPage
        eyebrow="Plug-ins"
        title="No settings here"
        description={
          safeMode
            ? `Chef is in safe mode, so the settings of “${pluginId}” are off. Leave safe mode to open them.`
            : `The plug-in “${pluginId}” is off, or it has no settings.`
        }
      >
        <Button variant="outline" nativeButton={false} render={pluginsLink}>
          Open plug-ins
        </Button>
      </SettingsPage>
    );

  return (
    <SettingsPage
      eyebrow="Plug-ins"
      title={first.pluginName}
      description="These settings come from the plug-in."
    >
      {sections.map((section) => (
        <SettingsSection key={section.key} title={section.title}>
          <PluginPart
            onFailure={section.onFailure}
            fallback={
              <p className="text-sm text-muted-foreground">
                {section.title} stopped working. The error is on {section.pluginName}’s row in
                Marketplace › Plug-ins.
              </p>
            }
          >
            <section.component />
          </PluginPart>
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}
