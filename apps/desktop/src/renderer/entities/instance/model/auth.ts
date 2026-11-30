import type { InstanceAuth } from "@chef/protocol";
import { useEffect, useState } from "react";

import { desktop, type ConnectionState } from "../../../shared/api";

// SAFETY: a daemon that predates instance sign-in advertises nothing; offer only the password form and keep sign-up closed rather than guess.
const legacyAuth: InstanceAuth = { signUp: false, methods: [{ type: "password" }] };

const authOf = (state: ConnectionState): InstanceAuth | undefined =>
  state.environment ? (state.environment.auth ?? legacyAuth) : undefined;

// SAFETY: the preview serves every instance from the local daemon, so its hello stands in for the instance's own until clients connect to remote daemons.
export function useInstanceAuth(): InstanceAuth | undefined {
  const [auth, setAuth] = useState<InstanceAuth | undefined>();

  useEffect(() => {
    let current = true;

    void desktop.connectionState().then((state) => {
      if (current) setAuth(authOf(state));
    });

    const unsubscribe = desktop.onConnectionChange((state) => setAuth(authOf(state)));

    return () => {
      current = false;
      unsubscribe();
    };
  }, []);

  return auth;
}
