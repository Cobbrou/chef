import type { SignInMethod } from "@chef/protocol";
import { Link } from "@tanstack/react-router";
import { Match } from "effect";

import { AccessLayout } from "./AccessLayout";
import { accessLink, BackToThisComputer, InstanceAccess } from "./InstanceAccess";
import { PasswordSignIn } from "./PasswordSignIn";

// SAFETY: one branch per advertised method; a new member of SignInMethod fails this match at compile time until it has its own control.
const signInControl = (instanceId: string, method: SignInMethod) =>
  Match.value(method).pipe(
    Match.when({ type: "password" }, () => (
      <PasswordSignIn key={method.type} instanceId={instanceId} />
    )),
    Match.exhaustive,
  );

export function SignInPage({ instanceId }: { instanceId: string }) {
  return (
    <InstanceAccess instanceId={instanceId}>
      {(instance, auth) => (
        <AccessLayout
          title={`Sign in to ${instance.name}`}
          description={
            <>
              You’re connecting to{" "}
              <span className="font-medium text-foreground">{instance.address}</span>.
            </>
          }
          footer={
            <div className="flex flex-col gap-3">
              {auth.signUp && (
                <p>
                  New to {instance.name}?{" "}
                  <Link
                    to="/instances/$instanceId/sign-up"
                    params={{ instanceId: instance.id }}
                    className={accessLink}
                  >
                    Create an account
                  </Link>
                </p>
              )}
              <p>
                <BackToThisComputer />
              </p>
            </div>
          }
        >
          {auth.methods.map((method) => signInControl(instance.id, method))}
        </AccessLayout>
      )}
    </InstanceAccess>
  );
}
