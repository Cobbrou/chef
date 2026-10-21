import { IconClaudeai } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconClaudeai";
import { IconConsole } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconConsole";
import { IconOpenaiCodex } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconOpenaiCodex";
import type { AgentAccount } from "@chef/domain";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@chef/ui/components/accordion";
import { Switch } from "@chef/ui/components/switch";
import type { ReactNode } from "react";

import type { AgentAccountStatusLoad } from "../../../shared/model";

const subscriptionNames: Record<string, string> = {
  pro: "Claude Pro Subscription",
  max: "Claude Max Subscription",
  team: "Claude Team Subscription",
  enterprise: "Claude Enterprise Subscription",
};

export function ProviderAccount({
  account,
  load,
  open,
  switchRef,
  disabled,
  toggleError,
  onEnabledChange,
  children,
}: {
  account: AgentAccount;
  load: AgentAccountStatusLoad | undefined;
  open: boolean;
  switchRef: (node: HTMLElement | null) => void;
  disabled: boolean;
  toggleError?: string;
  onEnabledChange: (enabled: boolean) => void;
  children: ReactNode;
}) {
  const status = load?.status;
  const verified =
    !load?.loading && !load?.error && status?.available && status.authentication === "ready";

  const subscriptionReady = verified && status.authKind === "subscription";

  const connection =
    !load || load.loading
      ? "Checking…"
      : load.error || !status
        ? "Status unavailable"
        : !status.available
          ? "CLI unavailable"
          : status.authentication === "required"
            ? "Sign-in required"
            : status.authentication !== "ready"
              ? "Connection unverified"
              : account.configDirectory !== null && !subscriptionReady
                ? "Subscription required"
                : "Connected";

  const plan = status?.subscriptionType
    ? (subscriptionNames[status.subscriptionType] ??
      `Claude Subscription (${status.subscriptionType})`)
    : "Claude Subscription (plan unavailable)";

  const billing = status?.available
    ? status.authKind === "subscription"
      ? plan
      : status.authKind === "api-key"
        ? "API billing"
        : "Billing unverified"
    : undefined;

  return (
    <AccordionItem value={account.id}>
      <div className="flex items-center gap-6 px-4">
        <div className="min-w-0 flex-1">
          <AccordionTrigger
            className="items-center"
            aria-label={`Account details for ${account.name}`}
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-md border bg-muted/40 text-muted-foreground [&_svg]:size-4"
              >
                {account.harnessId === "claude" ? (
                  <IconClaudeai />
                ) : account.harnessId === "codex" ? (
                  <IconOpenaiCodex />
                ) : account.harnessId === "custom-acp" ? (
                  <IconConsole />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium wrap-anywhere">{account.name}</span>
                <span
                  role="status"
                  className="mt-0.5 block text-xs font-normal text-muted-foreground wrap-anywhere"
                >
                  {verified && status.identity ? (
                    <>
                      Connected as <span>{status.identity}</span>
                    </>
                  ) : (
                    connection
                  )}
                  {!load?.loading && !load?.error && billing ? ` · ${billing}` : ""}
                  {!account.enabled && " · Disabled in Chef"}
                </span>
              </span>
            </span>
          </AccordionTrigger>
        </div>
        <Switch
          ref={switchRef}
          aria-label={`Use ${account.name}`}
          aria-describedby={toggleError ? `account-toggle-error-${account.id}` : undefined}
          checked={account.enabled}
          disabled={disabled}
          onCheckedChange={onEnabledChange}
        />
      </div>
      {toggleError && (
        <p
          id={`account-toggle-error-${account.id}`}
          role="alert"
          className="px-4 pb-3 text-sm text-destructive"
        >
          {toggleError}
        </p>
      )}
      <AccordionContent>{open && children}</AccordionContent>
    </AccordionItem>
  );
}
