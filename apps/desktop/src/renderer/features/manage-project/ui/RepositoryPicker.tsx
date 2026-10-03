import { IconCheckmark1Small } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCheckmark1Small";
import { IconFolderOpen } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFolderOpen";
import {
  cloneFolderName,
  type ForgeHost,
  type ForgeProvider,
  type ForgeStatus,
  type LocalTool,
} from "@chef/domain";
import type { ForgePage } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import { Toggle } from "@chef/ui/components/toggle";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { RepositoryIcon } from "../../../entities/repository";
import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { remoteKey, type RepositoryDraft } from "../model/draft";

type Tab = ForgeProvider | "local" | "url";

type ForgeListing =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; page: ForgePage; loadingMore: boolean; moreError?: string };

/** A forge CLI's report, or why it couldn't be asked. */
type StatusLoad = ForgeStatus | { cli: "failed"; message: string };

const tabs: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "github", label: "GitHub" },
  { id: "gitlab", label: "GitLab" },
  { id: "local", label: "Local" },
  { id: "url", label: "URL" },
];

const forgeNames = { github: "GitHub", gitlab: "GitLab" } as const;
const forgeCli = { github: "gh", gitlab: "glab" } as const;
const forgeProviders = ["github", "gitlab"] as const;
const noDisabledHosts: ReadonlyArray<ForgeHost> = [];
const skeletonWidths = ["w-2/5", "w-3/5", "w-1/2", "w-2/3", "w-1/3", "w-3/4"];

export function RepositoryPicker({
  selected,
  attached,
  onToggle,
}: {
  /** Keys of repositories picked in this drawer. */
  selected: ReadonlySet<string>;
  /** Keys of repositories already in the Project. */
  attached: ReadonlySet<string>;
  onToggle(draft: RepositoryDraft): void;
}) {
  /** Tab the user picked; until then the default forge or the first installed CLI. */
  const [chosenTab, setTab] = useState<Tab>();
  const [tools, setTools] = useState<ReadonlyArray<LocalTool>>();
  const [toolsFailed, setToolsFailed] = useState(false);
  const [statuses, setStatuses] = useState<Partial<Record<ForgeProvider, StatusLoad>>>({});
  const [listings, setListings] = useState<Record<string, ForgeListing>>({});
  const { view } = useDesktopState();
  const disabledHosts =
    view.status === "ready" ? view.snapshot.disabledForgeHosts : noDisabledHosts;

  const defaultForge = view.status === "ready" ? view.snapshot.defaultForge : null;
  /** Hostname the list is narrowed to; unset or stale shows every host. */
  const [hostScope, setHostScope] = useState<string>();
  const [filter, setFilter] = useState("");
  const [path, setPath] = useState("");
  const [url, setUrl] = useState("");
  const [inputError, setInputError] = useState<string>();
  const mounted = useRef(true);
  const inFlight = useRef(new Set<string>());

  function readStatus(forge: ForgeProvider) {
    setStatuses((current) => ({ ...current, [forge]: undefined }));
    void desktop.forgeStatus(forge).then(
      (status) => {
        if (mounted.current) setStatuses((current) => ({ ...current, [forge]: status }));
      },
      (failure) => {
        if (mounted.current)
          setStatuses((current) => ({
            ...current,
            [forge]: { cli: "failed", message: userMessage(failure) },
          }));
      },
    );
  }

  useEffect(() => {
    mounted.current = true;
    void desktop.tools().then(
      (result) => {
        if (mounted.current) setTools(result);
      },
      () => {
        if (mounted.current) setToolsFailed(true);
      },
    );

    // gh answers in about a second; glab may take longer, so each forge loads on its own.
    for (const forge of forgeProviders) readStatus(forge);

    return () => {
      mounted.current = false;
    };
  }, []);

  const installed = (forge: ForgeProvider) =>
    tools?.some((tool) => tool.id === forgeCli[forge] && tool.status === "installed") === true;

  // Opens on a forge the user can actually browse, so the list loads without a click.
  const tab: Tab | undefined =
    chosenTab ??
    (toolsFailed
      ? (defaultForge ?? "github")
      : tools === undefined
        ? undefined
        : defaultForge && installed(defaultForge)
          ? defaultForge
          : (forgeProviders.find(installed) ?? "local"));

  const provider = tab === "github" || tab === "gitlab" ? tab : undefined;
  const status = provider ? statuses[provider] : undefined;
  const cliMissing =
    provider !== undefined &&
    (status?.cli === "missing" ||
      tools?.some((tool) => tool.id === forgeCli[provider] && tool.status === "missing") === true);

  // Every signed-in host left on in Settings › Forges is listed together.
  const signIns = status?.cli === "installed" ? status.signIns : undefined;
  const hostnames = useMemo(
    () =>
      (signIns ?? [])
        .filter(
          ({ hostname }) =>
            !disabledHosts.some((host) => host.provider === provider && host.hostname === hostname),
        )
        .map(({ hostname }) => hostname),
    [provider, signIns, disabledHosts],
  );

  async function load(forge: ForgeProvider, hostname: string, page: number) {
    const key = `${forge}@${hostname}`;

    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setListings((current) => {
      const existing = current[key];

      return {
        ...current,
        [key]:
          page > 1 && existing?.status === "ready"
            ? { ...existing, loadingMore: true, moreError: undefined }
            : { status: "loading" },
      };
    });

    try {
      const result = await desktop.forgeRepositories({ provider: forge, hostname, page });

      if (!mounted.current) return;
      setListings((current) => {
        const existing = current[key];

        return {
          ...current,
          [key]: {
            status: "ready",
            loadingMore: false,
            page:
              page > 1 && existing?.status === "ready"
                ? {
                    ...result,
                    repositories: [...existing.page.repositories, ...result.repositories],
                  }
                : result,
          },
        };
      });
    } catch (failure) {
      if (!mounted.current) return;
      setListings((current) => {
        const existing = current[key];

        return {
          ...current,
          [key]:
            page > 1 && existing?.status === "ready"
              ? { ...existing, loadingMore: false, moreError: userMessage(failure) }
              : { status: "error", message: userMessage(failure) },
        };
      });
    } finally {
      inFlight.current.delete(key);
    }
  }

  useEffect(() => {
    if (!provider || cliMissing) return;

    for (const hostname of hostnames)
      if (listings[`${provider}@${hostname}`] === undefined) void load(provider, hostname, 1);
  }, [provider, cliMissing, listings, hostnames]);

  function addLocal(directory: string) {
    const trimmed = directory.trim();

    if (!trimmed) return;
    const key = `local:${trimmed}`;

    if (!selected.has(key))
      onToggle({
        key,
        label: trimmed.split(/[\\/]/).findLast(Boolean) ?? trimmed,
        source: { type: "local", path: trimmed },
        provider: null,
        avatarUrl: null,
      });

    setPath("");
  }

  function addUrl() {
    const trimmed = url.trim();

    if (!trimmed) return;
    const key = remoteKey(trimmed);

    if (attached.has(key)) {
      setInputError("This repository is already in the project.");

      return;
    }

    if (!selected.has(key))
      onToggle({
        key,
        label: cloneFolderName(trimmed),
        source: { type: "clone", provider: "git", url: trimmed },
        provider: null,
        avatarUrl: null,
      });

    setUrl("");
  }

  async function browse() {
    try {
      const directory = await desktop.chooseDirectory();

      if (directory !== null && mounted.current) addLocal(directory);
    } catch (failure) {
      if (mounted.current) setInputError(userMessage(failure));
    }
  }

  // Enter adds the typed entry instead of submitting the whole drawer.
  const onEnter = (add: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  };

  const query = filter.trim().toLowerCase();

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Repository source"
        className="grid grid-cols-4 gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setInputError(undefined);
            }}
            className="h-7 rounded-md text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="min-h-64">
        {provider && cliMissing && (
          <div className="space-y-3 rounded-lg border border-dashed p-4 text-sm leading-6">
            <p>
              Install the {forgeNames[provider]} CLI and run{" "}
              <code className="rounded bg-muted px-1 font-mono text-xs">
                {forgeCli[provider]} auth login
              </code>{" "}
              to browse your repositories. Chef uses its authentication and never stores a token.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setTab("url")}>
              Add by URL instead
            </Button>
          </div>
        )}

        {provider && !cliMissing && status && status.cli !== "installed" && (
          <ForgeNotice onRetry={() => readStatus(provider)} onUseUrl={() => setTab("url")}>
            {status.cli === "failed"
              ? `Couldn’t check your ${forgeCli[provider]} sign-ins. ${status.message}`
              : `Chef couldn’t read your ${forgeCli[provider]} sign-ins. Update ${forgeCli[provider]}, then try again.`}
          </ForgeNotice>
        )}

        {provider && !cliMissing && signIns?.length === 0 && (
          <ForgeNotice onRetry={() => readStatus(provider)} onUseUrl={() => setTab("url")}>
            Sign in with{" "}
            <code className="rounded bg-muted px-1 font-mono text-xs">
              {forgeCli[provider]} auth login
            </code>{" "}
            to browse your {forgeNames[provider]} repositories, then try again.
          </ForgeNotice>
        )}

        {provider &&
          !cliMissing &&
          signIns !== undefined &&
          signIns.length > 0 &&
          hostnames.length === 0 && (
            <ForgeNotice onUseUrl={() => setTab("url")}>
              Every {forgeNames[provider]} host is turned off in Settings › Forges.
            </ForgeNotice>
          )}

        {provider && !cliMissing && (status === undefined || hostnames.length > 0) && (
          <div className="space-y-2">
            <Input
              type="search"
              aria-label={`Filter ${forgeNames[provider]} repositories`}
              placeholder="Filter repositories"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            {hostnames.length > 1 && (
              <div
                role="group"
                aria-label={`${forgeNames[provider]} hosts`}
                className="flex flex-wrap gap-0.5"
              >
                {[undefined, ...hostnames].map((hostname) => (
                  <Toggle
                    key={hostname ?? ""}
                    size="sm"
                    pressed={
                      hostname === undefined
                        ? !hostScope || !hostnames.includes(hostScope)
                        : hostScope === hostname
                    }
                    onPressedChange={() => setHostScope(hostname)}
                  >
                    {hostname ?? "All hosts"}
                  </Toggle>
                ))}
              </div>
            )}
            <div className="max-h-72 overflow-y-auto overscroll-contain rounded-lg border p-1">
              {status === undefined && (
                <div role="status">
                  <span className="sr-only">Checking your {forgeCli[provider]} sign-ins…</span>
                  {skeletonWidths.map((width) => (
                    <div key={width} className="flex h-9 items-center gap-2.5 px-2.5">
                      <div className="size-5 animate-pulse rounded-sm bg-muted" />
                      <div className={`h-3 animate-pulse rounded bg-muted ${width}`} />
                    </div>
                  ))}
                </div>
              )}
              {(hostScope && hostnames.includes(hostScope) ? [hostScope] : hostnames).map(
                (hostname) => (
                  <HostRepositories
                    key={hostname}
                    provider={provider}
                    hostname={hostname}
                    grouped={hostnames.length > 1}
                    listing={listings[`${provider}@${hostname}`]}
                    query={query}
                    selected={selected}
                    attached={attached}
                    onToggle={onToggle}
                    onLoad={(page) => void load(provider, hostname, page)}
                    onUseUrl={() => setTab("url")}
                  />
                ),
              )}
            </div>
          </div>
        )}

        {tab === "local" && (
          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => void browse()}
              className="w-full"
            >
              <IconFolderOpen aria-hidden="true" />
              Choose a repository folder…
            </Button>
            <div className="flex gap-2">
              <Input
                aria-label="Repository path"
                aria-describedby="local-help"
                value={path}
                onChange={(event) => setPath(event.target.value)}
                onKeyDown={onEnter(() => addLocal(path))}
                placeholder="/path/to/repository"
                className="min-w-0"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!path.trim()}
                onClick={() => addLocal(path)}
              >
                Add
              </Button>
            </div>
            <p id="local-help" className="text-xs leading-5 text-muted-foreground">
              Existing checkouts stay where they are; Chef only references them.
            </p>
          </div>
        )}

        {tab === "url" && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                aria-label="Git URL"
                aria-describedby={inputError ? "picker-error" : "url-help"}
                aria-invalid={Boolean(inputError)}
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setInputError(undefined);
                }}
                onKeyDown={onEnter(addUrl)}
                placeholder="git@github.com:team/api.git"
                className="min-w-0"
              />
              <Button type="button" variant="outline" disabled={!url.trim()} onClick={addUrl}>
                Add
              </Button>
            </div>
            <p id="url-help" className="text-xs leading-5 text-muted-foreground">
              HTTPS, SSH or a local path. Your usual Git authentication applies; never put a token
              in the URL.
            </p>
          </div>
        )}

        {inputError && (
          <p id="picker-error" role="alert" className="mt-2 text-sm text-destructive">
            {inputError}
          </p>
        )}
      </div>
    </div>
  );
}

function ForgeNotice({
  children,
  onRetry,
  onUseUrl,
}: {
  children: ReactNode;
  onRetry?(): void;
  onUseUrl(): void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-dashed p-4 text-sm leading-6">
      <p>{children}</p>
      <div className="flex gap-2">
        {onRetry && (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button type="button" variant={onRetry ? "ghost" : "outline"} size="sm" onClick={onUseUrl}>
          Add by URL instead
        </Button>
      </div>
    </div>
  );
}

function HostRepositories({
  provider,
  hostname,
  grouped,
  listing,
  query,
  selected,
  attached,
  onToggle,
  onLoad,
  onUseUrl,
}: {
  provider: ForgeProvider;
  hostname: string;
  /** Several hosts share the list: label each group with its host and account. */
  grouped: boolean;
  listing: ForgeListing | undefined;
  query: string;
  selected: ReadonlySet<string>;
  attached: ReadonlySet<string>;
  onToggle(draft: RepositoryDraft): void;
  onLoad(page: number): void;
  onUseUrl(): void;
}) {
  const label = `${forgeNames[provider]} repositories on ${hostname}`;
  const repositories =
    listing?.status === "ready"
      ? listing.page.repositories.filter((repository) =>
          repository.fullName.toLowerCase().includes(query),
        )
      : [];

  return (
    <div className="not-first:mt-1">
      {grouped && (
        <h3 className="flex min-w-0 items-baseline gap-1 px-2.5 pt-2 pb-1 text-xs text-muted-foreground">
          <span className="shrink-0 font-medium text-foreground">{hostname}</span>
          {listing?.status === "ready" && (
            <span className="truncate">· {listing.page.account}</span>
          )}
        </h3>
      )}

      {(listing === undefined || listing.status === "loading") && (
        <div role="status">
          <span className="sr-only">Loading repositories from {hostname}…</span>
          {skeletonWidths.slice(0, grouped ? 3 : 6).map((width) => (
            <div key={width} className="flex h-9 items-center gap-2.5 px-2.5">
              <div className="size-5 animate-pulse rounded-sm bg-muted" />
              <div className={`h-3 animate-pulse rounded bg-muted ${width}`} />
            </div>
          ))}
        </div>
      )}

      {listing?.status === "error" && (
        <div className="space-y-2 px-2.5 py-2">
          <p role="alert" className="text-sm leading-6 text-destructive">
            {listing.message}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onLoad(1)}>
              Retry
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onUseUrl}>
              Add by URL instead
            </Button>
          </div>
        </div>
      )}

      {listing?.status === "ready" && (
        <>
          {repositories.length === 0 ? (
            <p className="px-2.5 py-2 text-sm text-muted-foreground">
              {query
                ? `No loaded repository matches “${query}”.`
                : `No repositories on ${hostname} for this account.`}
            </p>
          ) : (
            <ul aria-label={label}>
              {repositories.map((repository) => {
                const key = remoteKey(repository.url);
                const inProject = attached.has(key);
                const picked = selected.has(key);

                return (
                  <li key={repository.url}>
                    <button
                      type="button"
                      aria-pressed={inProject || picked}
                      disabled={inProject}
                      onClick={() =>
                        onToggle({
                          key,
                          label: repository.fullName,
                          source: { type: "clone", provider, url: repository.url },
                          provider,
                          avatarUrl: repository.avatarUrl,
                        })
                      }
                      className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <RepositoryIcon repository={{ provider, avatarUrl: repository.avatarUrl }} />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="text-muted-foreground">{repository.owner}/</span>
                        {repository.name}
                      </span>
                      {inProject ? (
                        <span className="text-xs text-muted-foreground">In project</span>
                      ) : (
                        <span
                          aria-hidden="true"
                          data-checked={picked}
                          className="grid size-4 shrink-0 place-items-center rounded-sm border border-input data-[checked=true]:border-primary data-[checked=true]:bg-primary data-[checked=true]:text-primary-foreground"
                        >
                          {picked && <IconCheckmark1Small className="size-3.5" />}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {listing.page.nextPage !== null && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={listing.loadingMore}
              onClick={() => onLoad(listing.page.nextPage ?? 1)}
              className="w-full"
            >
              {listing.loadingMore ? "Loading…" : "Load more repositories"}
            </Button>
          )}
          {listing.moreError && (
            <p role="alert" className="px-2.5 py-1 text-sm text-destructive">
              {listing.moreError}
            </p>
          )}
        </>
      )}
    </div>
  );
}
