import { Button } from "@chef/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { useInstanceStore } from "../../../entities/instance";
import { AccessLayout } from "./AccessLayout";

function parseAddress(value: string): URL | null {
  const trimmed = value.trim();

  if (!trimmed) return null;

  try {
    const url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);

    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

export function ConnectInstancePage() {
  const join = useInstanceStore((state) => state.join);
  const navigate = useNavigate();
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const url = parseAddress(address);

    if (!url) {
      setError("Enter the address of a Chef instance, like chef.example.com.");

      return;
    }

    const instanceId = join(name.trim() || url.hostname, url.origin);
    void navigate({ to: "/instances/$instanceId/sign-in", params: { instanceId } });
  };

  return (
    <AccessLayout
      title="Connect to an instance"
      description="Use Chef on a daemon you host yourself, like a home server or a VPS."
      footer={
        <Link to="/" className="underline underline-offset-4 hover:text-foreground">
          Back to this computer
        </Link>
      }
    >
      <form onSubmit={submit} noValidate>
        <FieldGroup>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="instance-address">Instance address</FieldLabel>
            <Input
              id="instance-address"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              autoFocus
              placeholder="chef.example.com"
              value={address}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setAddress(event.target.value);
                setError(null);
              }}
            />
            {error ? (
              <FieldError>{error}</FieldError>
            ) : (
              <FieldDescription>The URL your instance’s admin gave you.</FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="instance-name">Name (optional)</FieldLabel>
            <Input
              id="instance-name"
              autoComplete="off"
              placeholder="Team server"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <FieldDescription>Shown in the sidebar’s instance menu.</FieldDescription>
          </Field>
          <Button type="submit">Continue</Button>
        </FieldGroup>
      </form>
    </AccessLayout>
  );
}
