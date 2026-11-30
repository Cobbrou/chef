import { Button } from "@chef/ui/components/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { useState, type FormEvent } from "react";

import { useInstanceStore } from "../../../entities/instance";
import { isEmail, useEnterInstance } from "../model/enter-instance";

export function PasswordSignIn({ instanceId }: { instanceId: string }) {
  const signIn = useInstanceStore((state) => state.signIn);
  const enter = useEnterInstance(instanceId);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = email.trim();

    if (!isEmail(trimmed) || !password) {
      setError("Enter your email and password.");

      return;
    }

    if (!signIn(instanceId, trimmed).ok) {
      setError("No account on this instance uses this email. Ask an admin to invite you.");

      return;
    }

    enter();
  };

  return (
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
  );
}
