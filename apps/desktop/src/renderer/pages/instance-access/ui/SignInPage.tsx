import { Button } from "@chef/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { localInstanceId, useInstanceStore } from "../../../entities/instance";
import { AccessLayout } from "./AccessLayout";

export function SignInPage({ instanceId }: { instanceId: string }) {
  const instance = useInstanceStore((state) =>
    state.remotes.find((remote) => remote.id === instanceId),
  );

  const signIn = useInstanceStore((state) => state.signIn);
  const switchTo = useInstanceStore((state) => state.switchTo);
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!instance)
    return (
      <AccessLayout
        title="Instance not found"
        description="It may have been removed from this computer."
        footer={
          <Link
            to="/instances/connect"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Connect to an instance
          </Link>
        }
      >
        <Button render={<Link to="/" />}>Back to this computer</Button>
      </AccessLayout>
    );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();

    if (!/^[^\s@]+@[^\s@]+$/.test(trimmed) || !password) {
      setError("Enter your email and password.");

      return;
    }

    signIn(instance.id, { name: trimmed.split("@")[0] ?? trimmed, email: trimmed });
    switchTo(instance.id);
    void navigate({ to: "/", replace: true });
  };

  return (
    <AccessLayout
      title={`Sign in to ${instance.name}`}
      description={
        <>
          You’re connecting to{" "}
          <span className="font-medium text-foreground">{instance.address}</span>.
        </>
      }
      footer={
        <Link
          to="/"
          onClick={() => switchTo(localInstanceId)}
          className="underline underline-offset-4 hover:text-foreground"
        >
          Back to this computer
        </Link>
      }
    >
      <form onSubmit={submit} noValidate>
        <FieldGroup>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="sign-in-email">Email</FieldLabel>
            <Input
              id="sign-in-email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              autoFocus
              placeholder="you@example.com"
              value={email}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="sign-in-password">Password</FieldLabel>
            <Input
              id="sign-in-password"
              type="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <Button type="submit">Sign in</Button>
        </FieldGroup>
      </form>
    </AccessLayout>
  );
}
