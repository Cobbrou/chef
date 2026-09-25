import { IconCircleHalfFill } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleHalfFill";
import { IconFolders } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFolders";
import { IconSettingsGear2 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsGear2";
import { IconToolbox } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconToolbox";

export const settingsSections = [
  { to: "/settings/general", label: "General", icon: IconSettingsGear2 },
  { to: "/settings/appearance", label: "Appearance", icon: IconCircleHalfFill },
  { to: "/settings/projects", label: "Projects", icon: IconFolders },
  { to: "/settings/tools", label: "Tools", icon: IconToolbox },
] as const;
