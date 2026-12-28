import type { CredentialAudience, CredentialRequest } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@chef/ui/components/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@chef/ui/components/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Spinner } from "@chef/ui/components/spinner";
import { Elevated } from "@chef/ui/fluid/elevated";
import { IconKey } from "@pixilui/icons/react/key";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { desktop, userMessage } from "../../../shared/api";

const audiences: ReadonlyArray<{ value: CredentialAudience; label: string }> = [
  { value: "agent", label: "Only this agent" },
  { value: "all", label: "All agents" },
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
  const [error, setError] = useState<string>();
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
      setError(`Enter the ${missing.label}, or deny this request.`);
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
      setError(userMessage(failure));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void respond("allow");
  }

  return (
    <Elevated
      offset={2}
      render={
        <section
          id={`approval-${approvalId}`}
          tabIndex={-1}
          aria-labelledby={`${id}-title`}
          aria-busy={busy}
        />
      }
      className="rounded-2xl p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <form noValidate autoComplete="off" onSubmit={submit} className="space-y-3">
        <header className="flex items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <IconKey aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0 flex-1 pt-px">
            <h2 id={`${id}-title`} className="text-sm leading-5 font-semibold">
              {request.fields.length === 1
                ? "The agent needs a credential"
                : "The agent needs credentials"}
            </h2>
            <p className="text-sm leading-5 break-words whitespace-pre-wrap text-muted-foreground">
              {request.reason}
            </p>
          </div>
        </header>
        {request.fields.map(({ name, label, saved }) => {
          const visible = shown.has(name);

          return (
            <Field key={name}>
              <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
              <InputGroup>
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
                  aria-describedby={`${id}-${name}-use`}
                  onChange={(event) => {
                    const { value } = event.target;

                    setValues((current) => ({ ...current, [name]: value }));
                    setError(undefined);
                  }}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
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
                    {visible ? "Hide" : "Show"}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldDescription id={`${id}-${name}-use`}>
                {saved ? "Replaces the one you saved as " : "Saved as "}
                <code className="font-mono">{name}</code>
              </FieldDescription>
            </Field>
          );
        })}
        <Field orientation="horizontal">
          <FieldLabel id={`${id}-audience`}>Who can use it</FieldLabel>
          <Select
            items={audiences}
            value={audience}
            disabled={busy}
            onValueChange={(value) => {
              if (value !== null) setAudience(value);
            }}
          >
            <SelectTrigger className="w-44 shrink-0" aria-labelledby={`${id}-audience`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {audiences.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <footer className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
            Chef encrypts it and keeps it out of the chat. The agent’s commands can use it. Delete
            it at any time in Settings.
          </p>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void respond("deny")}
            >
              {pending === "deny" && <Spinner />}Deny
            </Button>
            <Button type="submit" disabled={busy}>
              {pending === "allow" && <Spinner />}Save
            </Button>
          </div>
        </footer>
      </form>
    </Elevated>
  );
}
