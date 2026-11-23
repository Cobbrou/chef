import { IconArrowUpRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowUpRight";
import { IconUser } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconUser";
import type {
  AgentAccount,
  AgentAccountLogin,
  AgentAccountLoginPrompt,
  AgentAccountProvider,
  AgentAccountProviderLogin,
  ModelProviderLoginMethod,
} from "@chef/domain";
import { ThinkingShimmer } from "@chef/ui/agentui/thinking-shimmer";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import { Label } from "@chef/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@chef/ui/components/radio-group";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Spinner } from "@chef/ui/components/spinner";
import { Toggle } from "@chef/ui/components/toggle";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { useEnvironmentStore, type AgentAccountLoginLoad } from "../../../shared/model";
import { ProviderLogo } from "../../../shared/ui/provider-logo";
import { SettingsSection, settingsCard } from "./SettingsLayout";

type ProviderAccount = {
  account: AgentAccount;
  provider: AgentAccountProvider | undefined;
  loginLoad: AgentAccountLoginLoad | undefined;
};

// SAFETY: one provider row spans every account: each stored sign-in is one account, so a second sign-in to the same provider lands in an account of its own, created on demand and named after its login.
export function PiModelProviders({ description }: { description?: string }) {
  const { view } = useDesktopState();
  const accounts = view.status === "ready" ? view.snapshot.agentAccounts : [];
  const accountProviders = useEnvironmentStore((state) => state.accountProviders);
  const accountLogins = useEnvironmentStore((state) => state.accountLogins);
  const loadAccountProviders = useEnvironmentStore((state) => state.loadAccountProviders);
  const refreshAccountProviders = useEnvironmentStore((state) => state.refreshAccountProviders);
  const [search, setSearch] = useState("");
  const [connectedOnly, setConnectedOnly] = useState(false);
  const ids = accounts.map((account) => account.id).join(" ");

  useEffect(() => {
    for (const id of ids.split(" ").filter(Boolean)) loadAccountProviders(id);
  }, [ids, loadAccountProviders]);

  const primary = accounts[0];
  const load = primary ? accountProviders[primary.id] : undefined;
  const catalog = load?.providers?.providers ?? [];
  const perProvider = (providerId: string): ProviderAccount[] =>
    accounts.map((account) => ({
      account,
      provider: accountProviders[account.id]?.providers?.providers.find(
        (item) => item.id === providerId,
      ),
      loginLoad: accountLogins[account.id],
    }));

  const waiting = (providerId: string) =>
    accounts.some((account) => {
      const login = accountLogins[account.id]?.login;

      return login?.status === "waiting" && login.provider?.providerId === providerId;
    });

  const connected = (providerId: string) =>
    perProvider(providerId).some((entry) => entry.provider?.configured);

  const query = search.trim().toLowerCase();
  const shown = catalog.filter(
    (provider) =>
      waiting(provider.id) ||
      ((!connectedOnly || connected(provider.id)) &&
        (!query ||
          provider.name.toLowerCase().includes(query) ||
          provider.id.toLowerCase().includes(query))),
  );

  const configured = catalog.filter((provider) => connected(provider.id)).length;
  const filters = [
    { connected: false, label: "All" },
    { connected: true, label: `Connected (${configured})` },
  ];

  return (
    <SettingsSection
      title="Model providers"
      description={description}
      action={
        catalog.length > 0 ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {configured} of {catalog.length} configured
          </span>
        ) : undefined
      }
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            aria-label="Search providers"
            placeholder="Search providers"
            className="max-w-64"
            autoComplete="off"
            spellCheck={false}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div
            role="group"
            aria-label="Show providers"
            className="flex shrink-0 gap-0.5 rounded-lg border bg-background p-0.5"
          >
            {filters.map((filter) => (
              <Toggle
                key={filter.label}
                size="sm"
                pressed={connectedOnly === filter.connected}
                onPressedChange={() => setConnectedOnly(filter.connected)}
              >
                {filter.label}
              </Toggle>
            ))}
          </div>
        </div>
        <div className={settingsCard}>
          {!load?.providers && (!load || load.loading) ? (
            <div role="status" className="flex items-center px-3 py-2.5 text-sm">
              <ThinkingShimmer>Loading providers…</ThinkingShimmer>
            </div>
          ) : (
            load?.error &&
            primary && (
              <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">Unable to load providers. {load.error}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={load.loading}
                  onClick={() => refreshAccountProviders(primary.id)}
                >
                  {load.loading && <Spinner />}Try again
                </Button>
              </div>
            )
          )}
          {catalog.length > 0 && shown.length === 0 && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground">
              {query ? (
                <>
                  <span className="min-w-0 flex-1">No providers match “{search.trim()}”.</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSearch("")}>
                    Clear search
                  </Button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    No provider connected yet. Sign in or add an API key below.
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConnectedOnly(false)}
                  >
                    Show all providers
                  </Button>
                </>
              )}
            </div>
          )}
          {load?.providers && catalog.length === 0 && !load.error && (
            <div className="px-3 py-2.5 text-sm text-muted-foreground">
              Pi has no model providers available.
            </div>
          )}
          {shown.length > 0 && (
            <ScrollArea className="flex max-h-160 flex-col">
              <ul aria-label="Model providers" className="divide-y">
                {shown.map((provider) => (
                  <ProviderRow
                    key={provider.id}
                    provider={provider}
                    entries={perProvider(provider.id)}
                    last={accounts.length === 1}
                  />
                ))}
              </ul>
            </ScrollArea>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}

function ProviderRow({
  provider,
  entries,
  last,
}: {
  provider: AgentAccountProvider;
  entries: ReadonlyArray<ProviderAccount>;
  last: boolean;
}) {
  const startProviderLogin = useEnvironmentStore((state) => state.startProviderLogin);
  const loadAccountProviders = useEnvironmentStore((state) => state.loadAccountProviders);
  const refreshAccountProviders = useEnvironmentStore((state) => state.refreshAccountProviders);
  const refreshAccounts = useEnvironmentStore((state) => state.refreshAccounts);
  const [creating, setCreating] = useState<ModelProviderLoginMethod | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const freshLogin = entries.find((entry) => entry.account.id === fresh)?.loginLoad;

  // SAFETY: an account Chef created for a sign-in that then failed or was cancelled holds nothing, so it goes away again.
  useEffect(() => {
    const login = freshLogin?.login;

    if (!fresh || !login || freshLogin.pending || login.status === "waiting") return;
    setFresh(null);

    if (login.status !== "completed")
      void desktop
        .request({ type: "remove-agent-account", agentAccountId: fresh })
        .catch((cause: unknown) => setError(userMessage(cause)));
  }, [fresh, freshLogin]);

  const signedIn = entries.filter((entry) => entry.provider?.signedIn);
  const active = entries.find(
    (entry) =>
      entry.loginLoad?.pending ||
      (entry.loginLoad?.login?.status === "waiting" &&
        entry.loginLoad.login.provider?.providerId === provider.id),
  );

  const flowEntry = entries.find(
    (entry) =>
      entry.loginLoad?.login?.provider?.providerId === provider.id &&
      entry.loginLoad.login.status === "waiting",
  );

  const failed = entries.find(
    (entry) =>
      entry.loginLoad?.provider?.providerId === provider.id &&
      (entry.loginLoad.error ||
        (entry.loginLoad.login?.status === "failed" &&
          entry.loginLoad.login.provider?.providerId === provider.id)),
  );

  const environment = provider.configured && !provider.signedIn ? provider.source : null;
  const status =
    signedIn.length > 0
      ? `${signedIn.length} ${signedIn.length === 1 ? "account" : "accounts"} signed in`
      : environment
        ? `Configured · ${environment}`
        : "Not set up";

  const busy = active !== undefined || creating !== null || disconnecting !== null;

  // SAFETY: a sign-in goes to the first account not yet signed in to this provider; when every account is, a new automatically named account takes it.
  const start = async (method: ModelProviderLoginMethod) => {
    const free = entries.find((entry) => entry.provider && !entry.provider.signedIn);

    setError(null);

    if (free) {
      startProviderLogin(free.account.id, provider.id, method);

      return;
    }

    setCreating(method);

    try {
      const before = new Set(entries.map((entry) => entry.account.id));
      const snapshot = await desktop.request({ type: "create-agent-account" });
      const created = snapshot.agentAccounts.find((account) => !before.has(account.id));

      if (!created) throw new Error("Chef couldn't create an account for this sign-in.");
      loadAccountProviders(created.id);
      setFresh(created.id);
      startProviderLogin(created.id, provider.id, method);
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      setCreating(null);
    }
  };

  // SAFETY: an account exists only to hold sign-ins, so disconnecting its last one removes it too, unless it is the only account left.
  const disconnect = async (entry: ProviderAccount) => {
    setError(null);
    setDisconnecting(entry.account.id);

    try {
      const remaining = await desktop.signOutAgentAccountProvider(entry.account.id, provider.id);

      if (!last && !remaining.providers.some((item) => item.signedIn))
        await desktop.request({ type: "remove-agent-account", agentAccountId: entry.account.id });
      else refreshAccountProviders(entry.account.id);

      refreshAccounts();
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      setDisconnecting(null);
    }
  };

  return (
    <li aria-label={provider.name} className="space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <ProviderLogo providerId={provider.id} name={provider.name} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere">{provider.name}</p>
          <p className="mt-0.5 text-xs text-muted-foreground wrap-anywhere">{status}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {provider.apiKey && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Add API key for ${provider.name}`}
              disabled={busy}
              onClick={() => void start("api_key")}
            >
              {creating === "api_key" && <Spinner />}
              Add API key
            </Button>
          )}
          {provider.oauth && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Sign in to ${provider.name}`}
              disabled={busy}
              onClick={() => void start("oauth")}
            >
              {creating === "oauth" && <Spinner />}
              {signedIn.length > 0 ? "Sign in another account" : (provider.oauthLabel ?? "Sign in")}
            </Button>
          )}
        </div>
      </div>
      {signedIn.length > 0 && (
        <ul aria-label={`${provider.name} accounts`} className="space-y-1 ps-11">
          {signedIn.map((entry) => (
            <li
              key={entry.account.id}
              aria-label={entry.account.name}
              className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-1.5"
            >
              <IconUser aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
              <AccountName
                account={entry.account}
                source={entry.provider?.source ?? null}
                disabled={busy}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Disconnect ${entry.account.name} from ${provider.name}`}
                disabled={busy}
                onClick={() => void disconnect(entry)}
              >
                {disconnecting === entry.account.id && <Spinner />}
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      )}
      {flowEntry?.loginLoad?.login?.provider && (
        <LoginPanel
          agentAccountId={flowEntry.account.id}
          login={flowEntry.loginLoad.login}
          flow={flowEntry.loginLoad.login.provider}
          pending={flowEntry.loginLoad.pending}
          error={flowEntry.loginLoad.error}
          onRetry={() =>
            startProviderLogin(
              flowEntry.account.id,
              provider.id,
              flowEntry.loginLoad?.login?.provider?.method ?? "oauth",
            )
          }
        />
      )}
      {!flowEntry && failed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            {failed.loginLoad?.error ??
              failed.loginLoad?.login?.message ??
              `Unable to sign in to ${provider.name}.`}
          </span>
        </div>
      )}
      {error && (
        <div role="alert" className="text-sm">
          {error}
        </div>
      )}
    </li>
  );
}

function AccountName({
  account,
  source,
  disabled,
}: {
  account: AgentAccount;
  source: string | null;
  disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (editing || !restoreFocus.current) return;
    restoreFocus.current = false;
    renameButton.current?.focus();
  }, [editing]);

  const stop = () => {
    setEditing(false);
    setError(null);
    restoreFocus.current = true;
  };

  const save = async () => {
    const value = name.trim();

    if (!value || value.length > 64) {
      setError("Enter a name between 1 and 64 characters.");

      return;
    }

    if (value === account.name) {
      stop();

      return;
    }

    setPending(true);
    setError(null);

    try {
      await desktop.request({
        type: "rename-agent-account",
        agentAccountId: account.id,
        name: value,
      });

      stop();
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      setPending(false);
    }
  };

  if (editing)
    return (
      <form
        className="min-w-0 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            autoFocus
            aria-label={`Name for ${account.name}`}
            aria-invalid={error !== null}
            autoComplete="off"
            maxLength={64}
            className="w-60"
            value={name}
            disabled={pending}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !pending) {
                event.preventDefault();
                stop();
              }
            }}
          />
          <Button type="submit" size="sm" disabled={pending}>
            {pending && <Spinner />}Save
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={stop}>
            Cancel
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
      </form>
    );

  return (
    <>
      <span className="min-w-0 flex-1 text-sm wrap-anywhere">
        {account.name}
        <span className="text-xs text-muted-foreground">{source ? ` · ${source}` : ""}</span>
      </span>
      <Button
        ref={renameButton}
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Rename ${account.name}`}
        disabled={disabled}
        onClick={() => {
          setName(account.name);
          setEditing(true);
        }}
      >
        Rename
      </Button>
    </>
  );
}

function LoginPanel({
  agentAccountId,
  login,
  flow,
  pending,
  error,
  onRetry,
}: {
  agentAccountId: string;
  login: AgentAccountLogin;
  flow: AgentAccountProviderLogin;
  pending: AgentAccountLoginLoad["pending"];
  error: string | undefined;
  onRetry: () => void;
}) {
  const answerLoginPrompt = useEnvironmentStore((state) => state.answerLoginPrompt);
  const cancelLogin = useEnvironmentStore((state) => state.cancelLogin);
  const panel = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const deviceCode = flow.deviceCode;

  useEffect(() => {
    const node = panel.current;

    if (!node) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || pending !== null) return;
      event.preventDefault();
      event.stopPropagation();
      cancelLogin(agentAccountId);
    };

    node.addEventListener("keydown", onKeyDown);

    return () => node.removeEventListener("keydown", onKeyDown);
  }, [agentAccountId, cancelLogin, pending]);

  const cancel = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      autoFocus={!flow.prompt}
      disabled={pending !== null}
      onClick={() => cancelLogin(agentAccountId)}
    >
      {pending === "cancel" && <Spinner />}Cancel sign-in
    </Button>
  );

  return (
    <div ref={panel} className="space-y-3 rounded-md border p-3">
      {flow.prompt ? (
        <PromptForm
          key={flow.prompt.id}
          prompt={flow.prompt}
          pending={pending}
          onAnswer={(promptId, value) => answerLoginPrompt(agentAccountId, promptId, value)}
          cancel={cancel}
        />
      ) : (
        !login.url &&
        !deviceCode &&
        !flow.progress && (
          <p role="status" className="text-sm">
            <ThinkingShimmer>
              {pending === "answer" ? "Checking…" : `Connecting to ${flow.providerName}…`}
            </ThinkingShimmer>
          </p>
        )
      )}
      {login.url && (
        <div className="space-y-1">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={login.url} target="_blank" rel="noreferrer" />}
          >
            Open sign-in page
            <IconArrowUpRight data-icon="inline-end" aria-hidden="true" />
          </Button>
          {flow.instructions && (
            <p className="text-xs text-muted-foreground">{flow.instructions}</p>
          )}
        </div>
      )}
      {deviceCode && (
        <div className="space-y-2">
          <p className="text-sm">Enter this code on the verification page:</p>
          <p className="font-mono text-base font-medium">{deviceCode.userCode}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void navigator.clipboard.writeText(deviceCode.userCode).then(
                  () => setCopied("copied"),
                  () => setCopied("failed"),
                )
              }
            >
              Copy code
            </Button>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={deviceCode.verificationUri} target="_blank" rel="noreferrer" />}
            >
              Open verification page
              <IconArrowUpRight data-icon="inline-end" aria-hidden="true" />
            </Button>
            <span role="status" className="text-xs text-muted-foreground">
              {copied === "copied"
                ? "Code copied."
                : copied === "failed"
                  ? "Unable to copy. Select the code and copy it."
                  : ""}
            </span>
          </div>
        </div>
      )}
      {flow.progress && (
        <p role="status" className="text-sm">
          {flow.progress}
        </p>
      )}
      {flow.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {flow.links.map((link) => (
            <Button
              key={link.url}
              variant="link"
              size="sm"
              nativeButton={false}
              render={<a href={link.url} target="_blank" rel="noreferrer" />}
            >
              {link.label ?? link.url}
            </Button>
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending !== null}
            onClick={onRetry}
          >
            Try again
          </Button>
        </div>
      )}
      {!flow.prompt && cancel}
    </div>
  );
}

function PromptForm({
  prompt,
  pending,
  onAnswer,
  cancel,
}: {
  prompt: AgentAccountLoginPrompt;
  pending: AgentAccountLoginLoad["pending"];
  onAnswer: (promptId: string, value: string) => void;
  cancel: ReactNode;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const firstOption = useRef<HTMLButtonElement>(null);
  const ready = prompt.kind === "text" || value.trim() !== "";

  useEffect(() => {
    if (prompt.kind === "select") firstOption.current?.focus();
  }, [prompt.kind]);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();

        if (!ready || pending !== null) return;
        onAnswer(prompt.id, value);
        setValue("");
      }}
    >
      {prompt.kind === "select" ? (
        <>
          <p id={`${id}-label`} className="text-sm font-medium">
            {prompt.message}
          </p>
          <RadioGroup
            aria-labelledby={`${id}-label`}
            value={value}
            disabled={pending !== null}
            onValueChange={(next) => setValue(String(next))}
          >
            {prompt.options.map((option, index) => (
              <div key={option.id} className="flex items-center gap-3 rounded-lg border p-3">
                <RadioGroupItem
                  ref={index === 0 ? firstOption : undefined}
                  id={`${id}-option-${index}`}
                  value={option.id}
                  aria-labelledby={`${id}-option-${index}-name`}
                  aria-describedby={option.description ? `${id}-option-${index}-help` : undefined}
                />
                <Label htmlFor={`${id}-option-${index}`} className="flex-1">
                  <span>
                    <span id={`${id}-option-${index}-name`} className="block">
                      {option.label}
                    </span>
                    {option.description && (
                      <span
                        id={`${id}-option-${index}-help`}
                        className="mt-1 block text-xs font-normal text-muted-foreground"
                      >
                        {option.description}
                      </span>
                    )}
                  </span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        </>
      ) : (
        <div className="space-y-2">
          <Label htmlFor={`${id}-answer`}>{prompt.message}</Label>
          <Input
            autoFocus
            id={`${id}-answer`}
            type={prompt.kind === "secret" ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            maxLength={65_536}
            placeholder={prompt.placeholder ?? undefined}
            value={value}
            disabled={pending !== null}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!ready || pending !== null}>
          {pending === "answer" && <Spinner />}Continue
        </Button>
        {cancel}
      </div>
    </form>
  );
}
