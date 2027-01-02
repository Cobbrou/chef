import { webSearchProviderAnswer, type WebSearchConsent } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Label } from "@chef/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@chef/ui/components/radio-group";
import { Spinner } from "@chef/ui/components/spinner";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconSearch } from "@pixilui/icons/react/search";
import { useId, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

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
  const id = useId();
  const [slug, setSlug] = useState(providers[0].slug);
  const [pending, setPending] = useState<"allow" | "deny">();
  const [error, setError] = useState<string>();
  const busy = pending !== undefined;
  const chosen = providers.find((provider) => provider.slug === slug) ?? providers[0];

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
        answers: decision === "allow" ? { [webSearchProviderAnswer]: chosen.slug } : undefined,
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
            {providers.length > 1
              ? "The agent wants to search the web. Choose who it searches with."
              : `The agent wants to search the web with ${chosen.name}.`}
          </p>
        </div>
      </header>
      {providers.length > 1 && (
        <RadioGroup
          aria-label="Search provider"
          value={chosen.slug}
          disabled={busy}
          onValueChange={setSlug}
        >
          {providers.map((provider) => (
            <div key={provider.slug} className="flex items-center gap-2">
              <RadioGroupItem id={`${id}-${provider.slug}`} value={provider.slug} />
              <Label htmlFor={`${id}-${provider.slug}`}>{provider.name}</Label>
            </div>
          ))}
        </RadioGroup>
      )}
      <p aria-live="polite" className="text-sm leading-6 break-words">
        {chosen.notice}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        <a
          href={chosen.privacyUrl}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {chosen.name} privacy policy
        </a>
        . You can turn it off or switch in Marketplace › Connectors.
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
