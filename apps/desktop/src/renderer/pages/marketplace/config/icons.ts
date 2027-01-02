import type { MarketplaceConnector } from "@chef/domain";
import { IconAi } from "@pixilui/icons/react/ai";
import { IconAiBrain } from "@pixilui/icons/react/ai-brain";
import { IconBrowse } from "@pixilui/icons/react/browse";
import { IconCode } from "@pixilui/icons/react/code";
import { IconEdit } from "@pixilui/icons/react/edit";
import { IconPackage } from "@pixilui/icons/react/package";
import { IconPuzzle } from "@pixilui/icons/react/puzzle";
import { IconTheming } from "@pixilui/icons/react/theming";

import { connectorLogos } from "../../../shared/ui/connector-logos";

type Icon = typeof IconPuzzle;

export const packIcon: Icon = IconPackage;

const categoryIcons: ReadonlyMap<string, Icon> = new Map([
  ["coding", IconCode],
  ["design", IconTheming],
  ["writing", IconEdit],
]);

const pluginIcons: ReadonlyMap<string, Icon> = new Map([
  ["chef-claude-bridge", IconAiBrain],
  ["chef-antigravity-bridge", IconAiBrain],
  ["pi-web-access", IconBrowse],
]);

export const skillIcon = (category?: string): Icon =>
  (category !== undefined ? categoryIcons.get(category) : undefined) ?? IconAi;

export const pluginIcon = (slug?: string): Icon =>
  (slug !== undefined ? pluginIcons.get(slug) : undefined) ?? IconPuzzle;

export const connectorLogo = (connector: MarketplaceConnector | undefined) =>
  connector && (connector.logo ?? connectorLogos.get(connector.slug));
