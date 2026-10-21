import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import { Button } from "@chef/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@chef/ui/components/dialog";
import { Input } from "@chef/ui/components/input";
import { Label } from "@chef/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@chef/ui/components/radio-group";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Spinner } from "@chef/ui/components/spinner";
import { useEffect, useId, useRef, useState, type RefObject } from "react";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import { HarnessIcon } from "../../../shared/ui/harness-icon";
import { ProviderSignIn } from "./ProviderSignIn";

// SAFETY: these engines run on their own native sign-in and model, so Chef adds one account each and never signs in for them.
const agentManaged = [
  {
    id: "pi",
    name: "Pi",
    help: "Uses Pi's own providers. Configure them by running pi, then /login.",
  },
  { id: "omp", name: "OMP", help: "Uses OMP's own sign-in and model over ACP." },
  {
    id: "opencode",
    name: "OpenCode",
    help: "Uses OpenCode's own sign-in and models through opencode serve.",
  },
  {
    id: "opencode-acp",
    name: "OpenCode (ACP)",
    help: "Uses OpenCode's own sign-in and model over ACP.",
  },
] as const;

type Provider = "claude" | (typeof agentManaged)[number]["id"];

export function AddProviderDialog({
  disabled,
  triggerRef,
  onAdded,
}: {
  disabled: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onAdded: (id: string, name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setSession((value) => value + 1);
        setOpen(next);
      }}
    >
      <DialogTrigger
        ref={triggerRef}
        render={<Button type="button" size="sm" disabled={disabled} />}
      >
        <IconPlusMedium aria-hidden="true" />
        Add Provider
      </DialogTrigger>
      <DialogContent className="flex max-h-full flex-col" finalFocus={triggerRef}>
        <ScrollArea className="-m-4 flex min-h-0 flex-col">
          <div className="grid gap-4 p-4">
            <ProviderForm
              key={session}
              onAdded={(id, name) => {
                onAdded(id, name);
                setOpen(false);
              }}
            />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

function ProviderForm({ onAdded }: { onAdded: (id: string, name: string) => void }) {
  const id = useId();
  const { view } = useDesktopState();
  const [slot] = useState(() => `new:${crypto.randomUUID()}` as const);
  const login = useEnvironmentStore((state) => state.accountLogins[slot]?.login);
  const releaseLogin = useEnvironmentStore((state) => state.releaseLogin);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [stage, setStage] = useState<"provider" | "profile" | "connect">("provider");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const added = useRef(false);

  useEffect(() => () => releaseLogin(slot), [releaseLogin, slot]);

  useEffect(() => {
    if (login?.status !== "completed" || added.current) return;
    added.current = true;
    onAdded(login.agentAccountId, name.trim());
  }, [login, name, onAdded]);

  async function addAgentManaged(engine: (typeof agentManaged)[number]) {
    setAdding(true);
    setAddError(null);

    try {
      const { agentAccountId } = await desktop.createAgentAccount({
        type: "create-agent-account",
        harnessId: engine.id,
        name: engine.name,
      });

      onAdded(agentAccountId, engine.name);
    } catch (cause) {
      setAddError(`Couldn't add ${engine.name}. ${userMessage(cause)}`);
    } finally {
      setAdding(false);
    }
  }

  function continueWithName() {
    const value = name.trim();
    const taken =
      view.status === "ready" &&
      view.snapshot.agentAccounts.some(
        (account) => account.harnessId === provider && account.name === value,
      );

    const problem =
      !value || value.length > 64
        ? "Enter a name between 1 and 64 characters."
        : taken
          ? "An account with this name already exists for Claude Code."
          : null;

    setNameError(problem);

    if (problem) nameInput.current?.focus();
    else setStage("connect");
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add Provider</DialogTitle>
        <DialogDescription>
          {stage === "provider"
            ? "Choose a provider to connect."
            : stage === "profile"
              ? "Name a separate Claude Code profile. A Claude subscription is required."
              : "Sign in with your Claude subscription in the browser."}
        </DialogDescription>
      </DialogHeader>
      {stage === "provider" ? (
        <>
          <p id={`${id}-provider-label`} className="text-sm font-medium">
            Provider
          </p>
          <RadioGroup
            aria-labelledby={`${id}-provider-label`}
            value={provider}
            onValueChange={(value) => {
              if (value === "claude") setProvider(value);
              else {
                const engine = agentManaged.find((item) => item.id === value);

                if (engine) setProvider(engine.id);
              }

              setAddError(null);
            }}
          >
            <div className="flex items-center gap-3 rounded-lg border p-3">
              <RadioGroupItem
                id={`${id}-claude`}
                value="claude"
                aria-labelledby={`${id}-claude-name`}
                aria-describedby={`${id}-claude-help`}
              />
              <Label htmlFor={`${id}-claude`} className="flex-1">
                <HarnessIcon harnessId="claude" aria-hidden="true" />
                <span>
                  <span id={`${id}-claude-name`} className="block">
                    Claude Code
                  </span>
                  <span
                    id={`${id}-claude-help`}
                    className="mt-1 block text-xs font-normal text-muted-foreground"
                  >
                    Connect a Claude subscription.
                  </span>
                </span>
              </Label>
            </div>
            {agentManaged.map((engine) => {
              const added =
                view.status === "ready" &&
                view.snapshot.agentAccounts.some((account) => account.harnessId === engine.id);

              return (
                <div key={engine.id} className="flex items-center gap-3 rounded-lg border p-3">
                  <RadioGroupItem
                    id={`${id}-${engine.id}`}
                    value={engine.id}
                    disabled={added}
                    aria-labelledby={`${id}-${engine.id}-name`}
                    aria-describedby={`${id}-${engine.id}-help`}
                  />
                  <Label htmlFor={`${id}-${engine.id}`} className="flex-1">
                    <HarnessIcon harnessId={engine.id} aria-hidden="true" />
                    <span>
                      <span id={`${id}-${engine.id}-name`} className="block">
                        {engine.name}
                      </span>
                      <span
                        id={`${id}-${engine.id}-help`}
                        className="mt-1 block text-xs font-normal text-muted-foreground"
                      >
                        {added ? "Already added." : engine.help}
                      </span>
                    </span>
                  </Label>
                </div>
              );
            })}
            <div className="flex items-center gap-3 rounded-lg border p-3">
              <RadioGroupItem
                id={`${id}-codex`}
                value="codex"
                aria-labelledby={`${id}-codex-name`}
                disabled
                aria-describedby={`${id}-codex-help`}
              />
              <Label htmlFor={`${id}-codex`} className="flex-1">
                <HarnessIcon harnessId="codex" aria-hidden="true" />
                <span>
                  <span id={`${id}-codex-name`} className="block">
                    Codex
                  </span>
                  <span
                    id={`${id}-codex-help`}
                    className="mt-1 block text-xs font-normal text-muted-foreground"
                  >
                    Not available in this Chef build.
                  </span>
                </span>
              </Label>
            </div>
          </RadioGroup>
          {addError && (
            <p role="alert" className="text-sm text-destructive">
              {addError}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button
              type="button"
              disabled={!provider || adding}
              onClick={() => {
                const engine = agentManaged.find((item) => item.id === provider);

                if (engine) void addAgentManaged(engine);
                else setStage("profile");
              }}
            >
              {adding && <Spinner />}
              {provider === "claude" || !provider ? "Continue" : "Add"}
            </Button>
          </DialogFooter>
        </>
      ) : stage === "profile" ? (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            continueWithName();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>Account name</Label>
            <Input
              id={`${id}-name`}
              ref={nameInput}
              autoFocus
              name="accountName"
              autoComplete="off"
              maxLength={64}
              value={name}
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {nameError && (
              <p id={`${id}-name-error`} role="alert" className="text-sm text-destructive">
                {nameError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStage("provider");
                setNameError(null);
              }}
            >
              Back
            </Button>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit">Continue</Button>
          </DialogFooter>
        </form>
      ) : (
        <>
          <div className="space-y-3">
            <p className="text-sm font-medium">{name.trim()} · Claude Code</p>
            <ProviderSignIn
              target={{ kind: "new", slot, harnessId: "claude" }}
              accountName={name.trim()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                releaseLogin(slot);
                setStage("profile");
              }}
            >
              Back
            </Button>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          </DialogFooter>
        </>
      )}
    </>
  );
}
