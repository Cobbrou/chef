import type { MarketplacePlugin, PiExtensionCatalog } from "@chef/domain";
import { Badge } from "@chef/ui/components/badge";
import { Link } from "@tanstack/react-router";

import { pluginIcon } from "../config/icons";
import { pluginState } from "../lib/entries";
import { entryKey, installPlugin, updatePlugins } from "../model/actions";
import { useMarketplaceStore } from "../model/store";
import { EntryAction, EntryIcon, EntryRow } from "./MarketplaceLayout";

export function PluginEntry({
  plugin,
  plugins,
}: {
  plugin: MarketplacePlugin;
  plugins: PiExtensionCatalog | undefined;
}) {
  const { pkg, installed } = pluginState(plugin, plugins);
  const update = pkg?.updateAvailable ?? false;
  const busy = useMarketplaceStore(
    (state) =>
      state.running.has(entryKey("plugin", plugin.slug)) ||
      (update && state.running.has("plugins:update")),
  );

  return (
    <EntryRow
      media={<EntryIcon icon={pluginIcon(plugin.slug)} />}
      name={plugin.slug}
      badges={plugin.origin.type === "builtin" && <Badge variant="secondary">Built-in</Badge>}
      description={plugin.summary}
      link={(children, className) => (
        <Link to="/marketplace/plugins/$slug" params={{ slug: plugin.slug }} className={className}>
          {children}
        </Link>
      )}
    >
      {(plugins || plugin.origin.type === "builtin") && (
        <EntryAction
          name={plugin.slug}
          installed={installed}
          update={update}
          busy={busy}
          onInstall={() => void installPlugin(plugin)}
          onUpdate={() => pkg && void updatePlugins([pkg.source], plugin.slug)}
        />
      )}
    </EntryRow>
  );
}
