import { IconBrain } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconBrain";
import { IconCodeBrackets } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCodeBrackets";
import { IconColorPalette } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconColorPalette";
import { IconGlobe } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconGlobe";
import { IconPackage } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPackage";
import { IconPageText } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPageText";
import { IconPuzzle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPuzzle";
import { IconSparklesTwo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSparklesTwo";

type Icon = typeof IconPuzzle;

export const packIcon: Icon = IconPackage;

const categoryIcons: ReadonlyMap<string, Icon> = new Map([
  ["coding", IconCodeBrackets],
  ["design", IconColorPalette],
  ["writing", IconPageText],
]);

const pluginIcons: ReadonlyMap<string, Icon> = new Map([
  ["claude-bridge", IconBrain],
  ["pi-web-access", IconGlobe],
]);

export const skillIcon = (category?: string): Icon =>
  (category !== undefined ? categoryIcons.get(category) : undefined) ?? IconSparklesTwo;

export const pluginIcon = (slug?: string): Icon =>
  (slug !== undefined ? pluginIcons.get(slug) : undefined) ?? IconPuzzle;
