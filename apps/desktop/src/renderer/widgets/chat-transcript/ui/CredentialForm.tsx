import type { CredentialAudience, CredentialRequest } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { InlineSelectTrigger } from "@chef/ui/components/inline-select";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@chef/ui/components/input-group";
import { Select, SelectContent, SelectItem, SelectValue } from "@chef/ui/components/select";
import { Spinner } from "@chef/ui/components/spinner";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconHide } from "@pixilui/icons/react/hide";
import { IconLock } from "@pixilui/icons/react/lock";
import { IconReveal } from "@pixilui/icons/react/reveal";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { desktop, userMessage } from "../../../shared/api";

const audiences: ReadonlyArray<{ value: CredentialAudience; label: string }> = [
  { value: "agent", label: "this agent only" },
  { value: "all", label: "all agents" },
];

export function CredentialForm({
  missionId,
  threadId,
  approvalId,
  request,
}: {
  missionId: string | null;
  threadId: string;
  approvalId: string;
  request: CredentialRequest;
}) {
  const id = useId();
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const [audience, setAudience] = useState<CredentialAudience>("agent");
  const [pending, setPending] = useState<"allow" | "deny">();
  const [error, setError] = useState<{ field?: string; message: string }>();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const mounted = useRef(true);
  const busy = pending !== undefined;

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  async function respond(decision: "allow" | "deny") {
    if (busy) return;

    const missing = request.fields.find(({ name }) => !values[name]?.trim());

    if (decision === "allow" && missing) {
      setError({
        field: missing.name,
        message: `Enter the ${missing.label}, or deny this request.`,
      });

      inputs.current.get(missing.name)?.focus();

      return;
    }

    setPending(decision);
    setError(undefined);

    try {
      await desktop.respondApproval({
        type: "respond-approval",
        missionId,
        threadId,
        approvalId,
        decision,
        credentials: decision === "allow" ? { values, audience } : undefined,
      });

      if (mounted.current) setValues({});
    } catch (failure) {
      if (!mounted.current) return;
      setPending(undefined);
      setError({ message: userMessage(failure) });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void respond("allow");
  }

  const single = request.fields.length === 1;
  const reason = (
    <p className="text-xs leading-5 break-words whitespace-pre-wrap text-muted-foreground">
      {request.reason}
    </p>
  );

  return (
    <Elevated
      offset={2}
      render={
        <section
          id={`approval-${approvalId}`}
          tabIndex={-1}
          aria-label={single ? "The agent needs a credential" : "The agent needs credentials"}
          aria-busy={busy}
        />
      }
      className="rounded-2xl p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <form noValidate autoComplete="off" onSubmit={submit} className="space-y-2">
        {!single && reason}
        {request.fields.map(({ name, label, saved }) => {
          const visible = shown.has(name);
          const VisibilityIcon = visible ? IconHide : IconReveal;
          const failed = error !== undefined && (error.field ?? name) === name;

          return (
            <div key={name} className="space-y-1.5">
              <div>
                <label htmlFor={`${id}-${name}`} className="text-sm leading-5 font-medium">
                  {label}
                </label>
                {saved && (
                  <span id={`${id}-${name}-saved`} className="text-xs text-muted-foreground">
                    {" "}
                    · Replaces the saved one
                  </span>
                )}
                {single && reason}
              </div>
              <InputGroup size="compact">
                <InputGroupAddon>
                  <IconLock aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  id={`${id}-${name}`}
                  ref={(element: HTMLInputElement | null) => {
                    if (element) inputs.current.set(name, element);
                    else inputs.current.delete(name);
                  }}
                  type={visible ? "text" : "password"}
                  value={values[name] ?? ""}
                  disabled={busy}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={failed}
                  aria-describedby={
                    failed ? `${id}-error` : saved ? `${id}-${name}-saved` : undefined
                  }
                  onChange={(event) => {
                    const { value } = event.target;

                    setValues((current) => ({ ...current, [name]: value }));
                    setError(undefined);
                  }}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    disabled={busy}
                    aria-label={`${visible ? "Hide" : "Show"} ${label}`}
                    onClick={() =>
                      setShown((current) => {
                        const next = new Set(current);

                        if (!next.delete(name)) next.add(name);

                        return next;
                      })
                    }
                  >
                    <VisibilityIcon aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </div>
          );
        })}
        {error && (
          <p id={`${id}-error`} role="alert" className="text-xs leading-5 text-destructive">
            {error.message}
          </p>
        )}
        <footer className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs leading-5 text-muted-foreground">
            <span id={`${id}-audience`}>Available to</span>{" "}
            <Select
              items={audiences}
              value={audience}
              disabled={busy}
              onValueChange={(value) => {
                if (value !== null) setAudience(value);
              }}
            >
              <InlineSelectTrigger aria-labelledby={`${id}-audience ${id}-audience-value`}>
                <SelectValue id={`${id}-audience-value`} />
              </InlineSelectTrigger>
              <SelectContent>
                {audiences.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </p>
          <div className="ml-auto flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void respond("deny")}
            >
              {pending === "deny" && <Spinner />}Deny
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {pending === "allow" && <Spinner />}Save
            </Button>
          </div>
        </footer>
      </form>
    </Elevated>
  );
}
