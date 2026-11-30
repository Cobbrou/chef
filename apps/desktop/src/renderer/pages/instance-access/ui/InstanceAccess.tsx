import type { InstanceAuth } from "@chef/protocol";
import { ThinkingShimmer } from "@chef/ui/agentui/thinking-shimmer";
import { Button } from "@chef/ui/components/button";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import {
  localInstanceId,
  useInstanceAuth,
  useInstanceStore,
  type RemoteInstance,
} from "../../../entities/instance";
import { AccessLayout } from "./AccessLayout";

export const accessLink = "underline underline-offset-4 hover:text-foreground";

export function BackToThisComputer() {
  const switchTo = useInstanceStore((state) => state.switchTo);

  return (
    <Link to="/" onClick={() => switchTo(localInstanceId)} className={accessLink}>
      Back to this computer
    </Link>
  );
}

// SAFETY: sign-in and sign-up both need the joined instance and what it allows before rendering a form; this resolves both or explains why it can't.
export function InstanceAccess({
  instanceId,
  children,
}: {
  instanceId: string;
  children(instance: RemoteInstance, auth: InstanceAuth): ReactNode;
}) {
  const instance = useInstanceStore((state) =>
    state.remotes.find((remote) => remote.id === instanceId),
  );

  const auth = useInstanceAuth();

  if (!instance)
    return (
      <AccessLayout
        title="Instance not found"
        description="It may have been removed from this computer."
        footer={
          <Link to="/instances/connect" className={accessLink}>
            Connect to an instance
          </Link>
        }
      >
        <Button render={<Link to="/" />}>Back to this computer</Button>
      </AccessLayout>
    );

  if (!auth)
    return (
      <AccessLayout
        title={instance.name}
        description={instance.address}
        footer={<BackToThisComputer />}
      >
        <div role="status" className="flex justify-center">
          <ThinkingShimmer>Checking how to sign in…</ThinkingShimmer>
        </div>
      </AccessLayout>
    );

  return children(instance, auth);
}
