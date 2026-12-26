import type { CommandScope } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import { InputCopy } from "@chef/ui/components/input-copy";
import { Skeleton } from "@chef/ui/components/skeleton";
import { Spinner } from "@chef/ui/components/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@chef/ui/components/tabs";

import { CommandError } from "../../../shared/ui/command-error";
import {
  countdown,
  type PairingKind,
  type PairingStarted,
  type PairingState,
  pairingRequirement,
  reachedAddress,
  type RemoteListener,
} from "../model/devices";
import { Summary } from "./device-parts";
import { AccessSelect } from "./PairingAccess";
import { PairingQr } from "./PairingQr";

const kinds: ReadonlyArray<{ kind: PairingKind; label: string }> = [
  { kind: "phone", label: "Phone or tablet" },
  { kind: "computer", label: "Computer" },
];

export function PairingCode({
  title,
  note,
  state,
  now,
  listener,
  here,
  onKind,
  onAccess,
  onCustomize,
  onNewCode,
}: {
  title: string;
  note: string | null;
  state: PairingState;
  now: number;
  listener: RemoteListener;
  here: string;
  onKind(kind: PairingKind): void;
  onAccess(scopes: ReadonlyArray<CommandScope>): void;
  onCustomize(): void;
  onNewCode(): void;
}) {
  const { kind, step } = state;
  const started = step.stage === "offer" ? step.started : null;
  const minutes =
    step.stage === "expired"
      ? Math.max(
          1,
          Math.round(
            (Date.parse(step.started.offer.expiresAt) - Date.parse(step.started.offer.createdAt)) /
              60_000,
          ),
        )
      : 0;

  const access = (
    <AccessSelect
      scopes={state.access[kind]}
      here={here}
      onChoose={onAccess}
      onCustomize={onCustomize}
    />
  );

  const waiting = started && (
    <div>
      <div className="flex items-center gap-2 text-sm font-medium" role="status">
        <Spinner aria-hidden />
        {kind === "phone" ? "Waiting for a scan" : "Waiting for the other computer"}
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Expires in{" "}
        <span role="timer" aria-live="off" className="tabular-nums" data-testid="pairing-countdown">
          {countdown(started.offer, now).label}
        </span>{" "}
        and works once.
      </p>
    </div>
  );

  const ended = step.stage === "expired" && (
    <div role="status">
      <div className="text-sm font-medium">Nobody used this code in time</div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Codes last {minutes} {minutes === 1 ? "minute" : "minutes"}.
      </p>
    </div>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {note && `${note} `}
          {pairingRequirement(listener, here)}
        </DialogDescription>
      </DialogHeader>
      <Tabs
        className="min-w-0"
        value={kind}
        onValueChange={(value) => {
          const next = kinds.find((entry) => entry.kind === value);

          if (next) onKind(next.kind);
        }}
      >
        <TabsList aria-label="Device to pair" className="w-full">
          {kinds.map((entry) => (
            <TabsTrigger key={entry.kind} value={entry.kind} className="flex-1">
              {entry.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="phone">
          <div className="flex min-w-0 flex-col gap-5 pt-3 sm:flex-row">
            {step.stage === "offer" || step.stage === "expired" ? (
              <PairingQr link={step.started.link} expired={step.stage === "expired"} />
            ) : (
              <Skeleton className="size-52 shrink-0" />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              {ended || (
                <div>
                  <div className="text-sm font-medium">Scan with Chef on your phone</div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Open Servers, tap +, then scan this code.
                  </p>
                </div>
              )}
              {access}
              {waiting}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="computer">
          <div className="flex min-w-0 flex-col gap-4 pt-3">
            {ended || (
              <div>
                <div className="text-sm font-medium">
                  Paste this link in Chef on the other computer
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Open Settings, then Servers, and choose Add server.
                </p>
              </div>
            )}
            {started ? (
              <InputCopy variant="button" value={started.link} aria-label="Pairing link" />
            ) : (
              step.stage !== "expired" && <Skeleton className="h-9 w-full" />
            )}
            {access}
            {waiting}
          </div>
        </TabsContent>
      </Tabs>
      {step.stage === "failed" && <CommandError message={step.message} />}
      {started && <Typed started={started} listener={listener} kind={kind} />}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>
          {step.stage === "expired" ? "Close" : "Cancel"}
        </DialogClose>
        {(step.stage === "expired" || step.stage === "failed") && (
          <Button type="button" autoFocus onClick={onNewCode}>
            New code
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function Typed({
  started,
  listener,
  kind,
}: {
  started: PairingStarted;
  listener: RemoteListener;
  kind: PairingKind;
}) {
  const reached = reachedAddress(listener);

  return (
    <div className="flex flex-col gap-1.5" data-testid="pairing-typed">
      <p className="text-xs text-muted-foreground">
        {kind === "phone"
          ? "Can't scan? Type these in Chef instead."
          : "Can't paste it? Type these instead."}
      </p>
      <Summary
        rows={[
          ...(reached ? [{ label: "Address", value: reached, mono: true, copy: true }] : []),
          {
            label: "Code",
            value: started.shortCode,
            mono: true,
            copy: true,
            testId: "pairing-code",
          },
        ]}
      />
    </div>
  );
}
