import type { WebSearchConsent } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconSearch } from "@pixilui/icons/react/search";
import { useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

export function WebSearchConsentCard({
  missionId,
  threadId,
  approvalId,
  consent,
  notice,
}: {
  missionId: string | null;
  threadId: string;
  approvalId: string;
  consent: WebSearchConsent;
  notice: string | undefined;
}) {
  const [pending, setPending] = useState<"allow" | "deny">();
  const [error, setError] = useState<string>();
  const busy = pending !== undefined;

  async function respond(decision: "allow" | "deny") {
    setPending(decision);
    setError(undefined);

    try {
      await desktop.respondApproval({
        type: "respond-approval",
        missionId,
        threadId,
        approvalId,
        decision,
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
            The agent wants to search the web with {consent.provider}.
          </p>
        </div>
      </header>
      {notice && <p className="text-sm leading-6 break-words">{notice}</p>}
      <p className="text-xs leading-5 text-muted-foreground">
        <a
          href={consent.privacyUrl}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {consent.provider} privacy policy
        </a>
        . You can turn it off in Marketplace › Connectors.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <footer className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => void respond("deny")}>
          {pending === "deny" && <Spinner />}Not now
        </Button>
        <Button type="button" disabled={busy} onClick={() => void respond("allow")}>
          {pending === "allow" && <Spinner />}Turn on
        </Button>
      </footer>
    </Elevated>
  );
}
