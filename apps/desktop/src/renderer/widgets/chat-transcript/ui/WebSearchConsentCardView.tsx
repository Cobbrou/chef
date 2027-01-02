import { Button } from "@chef/ui/components/button";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconSearch } from "@pixilui/icons/react/search";
import type { ReactNode } from "react";

export function SearchConnectorView({
  name,
  logo,
  notice,
  privacyUrl,
  busy = false,
  turningOn = false,
  onTurnOn,
}: {
  name: string;
  logo?: string;
  notice: string;
  privacyUrl: string;
  busy?: boolean;
  turningOn?: boolean;
  onTurnOn(): void;
}) {
  return (
    <li className="flex items-start gap-2.5">
      {logo ? (
        <img src={logo} alt="" className="size-8 shrink-0 rounded-control border" />
      ) : (
        <span className="size-8 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <h3 className="text-body leading-5 weight-semibold">{name}</h3>
        <p className="text-caption leading-5 break-words text-muted-foreground">
          {notice}{" "}
          <a
            href={privacyUrl}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {name} privacy policy
          </a>
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        loading={turningOn}
        disabled={busy}
        aria-label={`Turn on ${name}`}
        onClick={onTurnOn}
      >
        Turn on
      </Button>
    </li>
  );
}

export function WebSearchConsentCardView({
  approvalId,
  bare = false,
  busy = false,
  declining = false,
  error,
  onDecline,
  children,
}: {
  approvalId: string;
  bare?: boolean;
  busy?: boolean;
  declining?: boolean;
  error?: string;
  onDecline(): void;
  children: ReactNode;
}) {
  const section = {
    id: `approval-${approvalId}`,
    tabIndex: -1,
    "aria-label": "Turn on web search",
    "aria-busy": busy,
  };

  const card = (
    <div className="flex flex-col gap-3">
      <header className="flex items-start gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-muted text-muted-foreground">
          <IconSearch aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-body leading-5 weight-semibold">Turn on web search?</h2>
          <p className="text-caption leading-5 text-muted-foreground">
            The agent wants to search the web. Turn on the connector it should use.
          </p>
        </div>
      </header>
      <ul className="flex flex-col gap-4">{children}</ul>
      {error !== undefined && (
        <p role="alert" className="text-caption leading-5 text-destructive">
          {error}
        </p>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption leading-5 text-muted-foreground">
          Add or turn off each one in Marketplace › Connectors.
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          loading={declining}
          disabled={busy}
          onClick={onDecline}
        >
          Not now
        </Button>
      </footer>
    </div>
  );

  return bare ? (
    <section {...section} className="outline-none">
      {card}
    </section>
  ) : (
    <Elevated
      offset={2}
      render={<section {...section} />}
      className="rounded-container p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {card}
    </Elevated>
  );
}
