import { IconTrashCanSimple } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCanSimple";
import { defaultForgeHosts, ForgeHostname, type ForgeProvider } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import { Schema } from "effect";
import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { RepositoryIcon } from "../../../entities/repository";
import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { SettingsPage, SettingsRow, SettingsSection, settingsCard } from "./SettingsLayout";

const forges = [
  { provider: "github", title: "GitHub", cli: "gh", example: "github.example.com" },
  { provider: "gitlab", title: "GitLab", cli: "glab", example: "gitlab.example.com" },
] as const;

const isHostname = Schema.is(ForgeHostname);

/** Accepts a bare hostname or a pasted URL and keeps only its hostname. */
function parseHostname(input: string): string | undefined {
  const trimmed = input.trim().toLowerCase();

  if (!trimmed) return undefined;

  try {
    const hostname = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).hostname;

    return isHostname(hostname) ? hostname : undefined;
  } catch {
    return undefined;
  }
}

export function ForgesSettings() {
  const { view } = useDesktopState();

  if (view.status !== "ready") return null;
  const hosts = [...defaultForgeHosts, ...view.snapshot.forgeHosts];

  return (
    <SettingsPage
      title="Forges"
      description="Hosts Chef browses when you add repositories. Each one uses its CLI’s sign-in; Chef never stores a token."
    >
      {forges.map((forge) => (
        <ForgeSection
          key={forge.provider}
          {...forge}
          hosts={hosts.filter((host) => host.provider === forge.provider)}
          taken={hosts}
        />
      ))}
    </SettingsPage>
  );
}

function ForgeSection({
  provider,
  title,
  cli,
  example,
  hosts,
  taken,
}: {
  provider: ForgeProvider;
  title: string;
  cli: string;
  example: string;
  hosts: ReadonlyArray<{ provider: ForgeProvider; hostname: string }>;
  taken: ReadonlyArray<{ provider: ForgeProvider; hostname: string }>;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const helpId = useId();

  function fail(message: string) {
    setError(message);
    input.current?.focus();
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const hostname = parseHostname(draft);

    if (!hostname) return fail(`Enter a hostname like ${example}.`);
    const existing = taken.find((host) => host.hostname === hostname);

    if (existing)
      return fail(
        existing.provider === provider
          ? `${hostname} is already in the list.`
          : `${hostname} is already a ${existing.provider === "github" ? "GitHub" : "GitLab"} host.`,
      );

    setPending(true);

    try {
      await desktop.request({ type: "add-forge-host", host: { provider, hostname } });
      setDraft("");
      setError(undefined);
    } catch (failure) {
      fail(userMessage(failure));
    } finally {
      setPending(false);
    }
  }

  async function remove(hostname: string) {
    try {
      await desktop.request({ type: "remove-forge-host", hostname });
      input.current?.focus();
    } catch (failure) {
      toast.error(userMessage(failure));
    }
  }

  return (
    <SettingsSection
      title={title}
      description={`Repositories are listed through ${cli} on every host below.`}
    >
      <div className={settingsCard}>
        <ul aria-label={`${title} hosts`} className="divide-y">
          {hosts.map(({ hostname }) => {
            const custom = !defaultForgeHosts.some((host) => host.hostname === hostname);

            return (
              <li key={hostname}>
                <SettingsRow
                  icon={<RepositoryIcon repository={{ provider, avatarUrl: null }} />}
                  title={hostname}
                  description={custom ? "Self-hosted" : "Default"}
                >
                  {custom && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${hostname}`}
                      onClick={() => void remove(hostname)}
                    >
                      <IconTrashCanSimple aria-hidden="true" />
                    </Button>
                  )}
                </SettingsRow>
              </li>
            );
          })}
        </ul>
        <form onSubmit={(event) => void add(event)} className="space-y-2 px-4 py-3">
          <div className="flex gap-2">
            <Input
              ref={input}
              aria-label={`${title} host`}
              aria-describedby={error ? errorId : helpId}
              aria-invalid={Boolean(error)}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(undefined);
              }}
              placeholder={example}
              className="min-w-0"
            />
            <Button type="submit" variant="outline" disabled={pending || !draft.trim()}>
              Add host
            </Button>
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : (
            <p id={helpId} className="text-xs text-muted-foreground">
              Sign in first with{" "}
              <code className="rounded bg-muted px-1 font-mono">
                {cli} auth login --hostname {example}
              </code>
              .
            </p>
          )}
        </form>
      </div>
    </SettingsSection>
  );
}
