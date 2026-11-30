import { Button } from "@chef/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { isEmail, minimumPasswordLength, useEnterInstance } from "../model/enter-instance";
import { AccessLayout } from "./AccessLayout";
import { accessLink, BackToThisComputer, InstanceAccess } from "./InstanceAccess";

type Errors = { name?: string; email?: string; password?: string };

function SignUpForm({ instanceId }: { instanceId: string }) {
  const enter = useEnterInstance(instanceId);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};

    if (!name.trim()) next.name = "Enter your name.";
    if (!isEmail(email.trim())) next.email = "Enter an email like you@example.com.";
    if (password.length < minimumPasswordLength)
      next.password = `Use at least ${minimumPasswordLength} characters.`;

    setErrors(next);

    if (Object.keys(next).length > 0) return;
    enter({ name: name.trim(), email: email.trim() });
  };

  const clear = (field: keyof Errors) => setErrors(({ [field]: _cleared, ...rest }) => rest);

  return (
    <form onSubmit={submit} noValidate>
      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="sign-up-name">Name</FieldLabel>
          <Input
            id="sign-up-name"
            autoComplete="name"
            autoFocus
            value={name}
            aria-invalid={errors.name ? true : undefined}
            onChange={(event) => {
              setName(event.target.value);
              clear("name");
            }}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={errors.email ? true : undefined}>
          <FieldLabel htmlFor="sign-up-email">Email</FieldLabel>
          <Input
            id="sign-up-email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            aria-invalid={errors.email ? true : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
              clear("email");
            }}
          />
          {errors.email && <FieldError>{errors.email}</FieldError>}
        </Field>
        <Field data-invalid={errors.password ? true : undefined}>
          <FieldLabel htmlFor="sign-up-password">Password</FieldLabel>
          <Input
            id="sign-up-password"
            type="password"
            autoComplete="new-password"
            value={password}
            aria-invalid={errors.password ? true : undefined}
            onChange={(event) => {
              setPassword(event.target.value);
              clear("password");
            }}
          />
          {errors.password ? (
            <FieldError>{errors.password}</FieldError>
          ) : (
            <FieldDescription>At least {minimumPasswordLength} characters.</FieldDescription>
          )}
        </Field>
        <Button type="submit">Create account</Button>
      </FieldGroup>
    </form>
  );
}

export function SignUpPage({ instanceId }: { instanceId: string }) {
  return (
    <InstanceAccess instanceId={instanceId}>
      {(instance, auth) => {
        const signIn = (
          <Link
            to="/instances/$instanceId/sign-in"
            params={{ instanceId: instance.id }}
            className={accessLink}
          >
            Sign in
          </Link>
        );

        return auth.signUp ? (
          <AccessLayout
            title={`Create your account on ${instance.name}`}
            description={
              <>
                You’re joining{" "}
                <span className="font-medium text-foreground">{instance.address}</span>.
              </>
            }
            footer={
              <div className="flex flex-col gap-3">
                <p>Already have an account? {signIn}</p>
                <p>
                  <BackToThisComputer />
                </p>
              </div>
            }
          >
            <SignUpForm instanceId={instance.id} />
          </AccessLayout>
        ) : (
          <AccessLayout
            title="Sign-up is turned off"
            description={`${instance.name} doesn’t accept new accounts. Ask its admin to create one for you.`}
            footer={<BackToThisComputer />}
          >
            <Button
              render={
                <Link to="/instances/$instanceId/sign-in" params={{ instanceId: instance.id }} />
              }
            >
              Go to sign-in
            </Button>
          </AccessLayout>
        );
      }}
    </InstanceAccess>
  );
}
