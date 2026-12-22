import { IconColorPalette } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconColorPalette";
import { IconImac } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconImac";
import { IconMoon } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMoon";
import { IconSun } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSun";
import { useTheme } from "next-themes";

import {
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsCard,
  SettingsChoice,
} from "./SettingsLayout";
import { WallpaperSettings } from "./WallpaperSettings";

const themes = [
  { value: "light", label: "Light", icon: IconSun },
  { value: "dark", label: "Dark", icon: IconMoon },
  { value: "system", label: "System", icon: IconImac },
] as const;

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();

  return (
    <SettingsPage
      eyebrow="Preferences"
      title="Appearance"
      description="How Chef looks on this computer."
    >
      <SettingsSection title="Theme">
        <SettingsCard>
          <SettingsRow
            icon={<IconColorPalette />}
            title="Color theme"
            description="System follows your operating system setting."
          >
            <SettingsChoice
              label="Color theme"
              value={themes.find((item) => item.value === theme)?.value}
              options={themes}
              onChoose={setTheme}
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="Wallpaper">
        <SettingsCard>
          <WallpaperSettings />
        </SettingsCard>
      </SettingsSection>
    </SettingsPage>
  );
}
