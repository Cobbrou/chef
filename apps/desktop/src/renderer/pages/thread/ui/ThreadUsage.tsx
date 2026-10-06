import { IconChevronRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronRight";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chef/ui/components/collapsible";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@chef/ui/components/popover";

import type { ThreadUsageSummary } from "../model/thread-usage";

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const counts = new Intl.NumberFormat("en-US");

function costLabel(cost: number) {
  return cost > 0 && cost < 0.0001 ? "<$0.0001" : dollars.format(cost);
}

function durationLabel(duration: number | null) {
  if (duration === null) return "Unavailable";
  if (duration < 1000) return `${counts.format(duration)} ms`;
  return `${counts.format(Math.round(duration / 1000))} s`;
}

export function ThreadUsage({
  usage,
  loading,
  error,
}: {
  usage: ThreadUsageSummary;
  loading: boolean;
  error: string | undefined;
}) {
  const partial = usage.partial || loading || !!error;
  const amount = usage.costUsd === null ? "Cost unavailable" : costLabel(usage.costUsd);
  const state = error ? "Stale" : loading ? "Loading" : partial ? "Partial" : null;

  return (
    <Popover>
      <PopoverTrigger
        render={<Button type="button" variant="ghost" size="sm" />}
        aria-label={`Thread usage: ${amount}${state ? `, ${state.toLowerCase()}` : ""}`}
        title="Reported API-equivalent estimate, not your subscription invoice"
      >
        <span className="tabular-nums">{usage.costUsd === null ? amount : `≈ ${amount}`}</span>
        {state && <span>· {state}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-(--available-height) max-w-(--available-width)">
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain">
          <PopoverHeader>
            <PopoverTitle>Thread usage</PopoverTitle>
            <PopoverDescription>API-equivalent estimate · USD</PopoverDescription>
          </PopoverHeader>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p
                className={
                  usage.costUsd === null
                    ? "text-lg font-semibold"
                    : "text-3xl font-semibold tracking-tight tabular-nums"
                }
              >
                {amount}
              </p>
              {state && <Badge variant="secondary">{state}</Badge>}
            </div>
            {(partial || usage.costUsd === null) && (
              <p role="status" className="text-xs text-muted-foreground">
                {error
                  ? "History could not sync. Showing last reported usage."
                  : loading
                    ? "Loading history. Totals may be incomplete."
                    : usage.costUsd === null
                      ? "No cost reported. Missing usage is not zero."
                      : "Some queries have no complete report."}
              </p>
            )}
          </div>
          {usage.modelCosts.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Cost by model</p>
              <dl className="space-y-2">
                {usage.modelCosts.map((model) => (
                  <div key={model.model} className="flex items-start justify-between gap-3">
                    <dt className="min-w-0 wrap-anywhere" title={model.model}>
                      {model.model}
                    </dt>
                    <dd className="shrink-0 text-right tabular-nums">
                      {model.costUsd === null ? "Unavailable" : costLabel(model.costUsd)}
                      {model.partial && model.costUsd !== null && (
                        <span className="block text-xs text-muted-foreground">Partial</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <Collapsible>
            <CollapsibleTrigger
              className="w-full"
              render={<Button type="button" variant="ghost" size="sm" />}
            >
              <span className="flex flex-1 items-center justify-between gap-2">
                More info
                <IconChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 in-data-panel-open:rotate-90"
                />
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="space-y-4 pt-3">
                <dl className="space-y-2">
                  {(
                    [
                      ["Input tokens", usage.tokens?.inputTokens],
                      ["Output tokens", usage.tokens?.outputTokens],
                      ["Cache read tokens", usage.tokens?.cacheReadTokens],
                      ["Cache write tokens", usage.tokens?.cacheWriteTokens],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt>{label}</dt>
                      <dd className="shrink-0 text-right tabular-nums">
                        {value == null ? "Unavailable" : counts.format(value)}
                      </dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3">
                    <dt>Query duration</dt>
                    <dd className="shrink-0 text-right tabular-nums">
                      {durationLabel(usage.durationMs)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>API duration</dt>
                    <dd className="shrink-0 text-right tabular-nums">
                      {durationLabel(usage.apiDurationMs)}
                    </dd>
                  </div>
                </dl>
                <div className="space-y-2 text-xs text-muted-foreground">
                  <p>SDK-reported estimate, not a subscription invoice or an amount owed.</p>
                  <p>
                    Includes preparation and delegated agents. Resumed session totals are counted
                    once. Durations sum queries, not elapsed thread time.
                  </p>
                  <p>
                    {usage.reportedQueries} of {usage.queryCount} known queries reported across{" "}
                    {usage.runCount} {usage.runCount === 1 ? "run" : "runs"}.
                    {usage.tokensPartial ? " Token counts may be incomplete." : ""} Missing reports
                    cannot be reconstructed and are not zero.
                  </p>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </PopoverContent>
    </Popover>
  );
}
