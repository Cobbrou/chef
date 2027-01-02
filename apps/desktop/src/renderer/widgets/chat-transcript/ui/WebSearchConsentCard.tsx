import { webSearchProviderAnswer, type WebSearchConsent } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconSearch } from "@pixilui/icons/react/search";
import { useState } from "react";

import { desktop, userMessage } from "../../../shared/api";
import { connectorLogos } from "../../../shared/ui/connector-logos";

export function WebSearchConsentCard({
  missionId,
  threadId,
  approvalId,
  consent: { providers },
}: {
  missionId: string | null;
  threadId: string;
  approvalId: string;
  consent: WebSearchConsent;
}) {
  const [pending, setPending] = useState<string | null>();
  const [error, setError] = useState<string>();
  const busy = pending !== undefined;

  async function respond(provider: string | null) {
    setPending(provider);
    setError(undefined);

    try {
      await desktop.respondApproval({
        type: "respond-approval",
        missionId,
        threadId,
        approvalId,
        decision: provider === null ? "deny" : "allow",
        answers: provider === null ? undefined : { [webSearchProviderAnswer]: provider },
      });
    } catch (failure) {
      setPending(undefined);
      setError(`${userMessage(failure)} Try again.`);
    }
  }

  return (
    <Elevated
      offset={2}
      render={
        <section
          id={`approval-${approvalId}`}
          tabIndex={-1}
          aria-label="Turn on web search"
          aria-busy={busy}
        />
      }
      className="space-y-3 rounded-2xl p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <header className="flex items-start gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <IconSearch aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1 pt-px">
          <h2 className="text-sm leading-5 font-semibold">Turn on web search?</h2>
          <p className="text-xs leading-5 text-muted-foreground">
            The agent wants to search the web. Turn on the connector it should use.
          </p>
        </div>
      </header>
      <ul className="space-y-4">
        {providers.map((provider) => {
          const logo = connectorLogos.get(provider.slug);

          return (
            <li key={provider.slug} className="flex items-start gap-2.5">
              {logo ? (
                <img src={logo} alt="" className="size-8 shrink-0 rounded-md border" />
              ) : (
                <span className="size-8 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-sm leading-5 font-medium">{provider.name}</h3>
                <p className="text-xs leading-5 break-words text-muted-foreground">
                  {provider.notice}{" "}
                  <a
                    href={provider.privacyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                  >
                    {provider.name} privacy policy
                  </a>
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                aria-label={`Turn on ${provider.name}`}
                onClick={() => void respond(provider.slug)}
              >
                {pending === provider.slug && <Spinner />}Turn on
              </Button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs leading-5 text-muted-foreground">
          Add or turn off each one in Marketplace › Connectors.
        </p>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void respond(null)}>
          {pending === null && <Spinner />}Not now
        </Button>
      </footer>
    </Elevated>
  );
}
