import type { MarketplaceKind, MarketplacePlugin } from "@chef/domain";
import { toast } from "sonner";

import { desktop, userMessage } from "../../../shared/api";
import { useMarketplaceStore } from "./store";

export const entryKey = (kind: MarketplaceKind | "plugin", slug: string) => `${kind}:${slug}`;

const report = (title: string) => (cause: unknown) => {
  toast.error(title, { description: userMessage(cause) });
};

export const installSkills = (kind: "skill" | "pack", slug: string) =>
  useMarketplaceStore
    .getState()
    .track(entryKey(kind, slug), () =>
      useMarketplaceStore.getState().change({ type: "install-marketplace-entry", kind, slug }),
    )
    .then(
      () => {
        toast.success(`Installed ${slug}`);
      },
      report(`Couldn’t install ${slug}`),
    );

export const updateEntry = (
  kind: MarketplaceKind,
  slug: string,
  name: string,
  edits: "keep" | "replace",
) =>
  useMarketplaceStore
    .getState()
    .track(entryKey(kind, slug), () =>
      useMarketplaceStore
        .getState()
        .change({ type: "update-marketplace-entry", kind, slug, edits }),
    )
    .then(
      () => {
        toast.success(`Updated ${name}`);
      },
      report(`Couldn’t update ${name}`),
    );

export const installPlugin = ({ slug, origin }: MarketplacePlugin) => {
  if (origin.type === "builtin") return Promise.resolve();

  return useMarketplaceStore
    .getState()
    .track(entryKey("plugin", slug), () =>
      useMarketplaceStore
        .getState()
        .changePlugins(() =>
          desktop.changePiPackages({ type: "install-pi-package", source: origin.source }),
        ),
    )
    .then(
      () => {
        toast.success(`Installed ${slug}`);
      },
      report(`Couldn’t install ${slug}`),
    );
};

export const updatePlugins = (sources: ReadonlyArray<string>, label: string) =>
  useMarketplaceStore
    .getState()
    .track("plugins:update", () =>
      useMarketplaceStore
        .getState()
        .changePlugins(() => desktop.changePiPackages({ type: "update-pi-packages", sources })),
    )
    .then(
      () => {
        toast.success(`Updated ${label}`);
      },
      report(`Couldn’t update ${label}`),
    );

export const togglePlugin = (path: string, name: string, enabled: boolean) =>
  useMarketplaceStore
    .getState()
    .track("plugins:toggle", () =>
      useMarketplaceStore
        .getState()
        .changePlugins(() => desktop.setPiExtensionEnabled(path, enabled)),
    )
    .catch(report(`Couldn’t turn ${enabled ? "on" : "off"} ${name}`));
