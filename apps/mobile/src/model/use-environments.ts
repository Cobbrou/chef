import { useSyncExternalStore } from "react";

import { environments, type EnvironmentView } from "./environments";

export function useEnvironments(): ReadonlyArray<EnvironmentView> {
  return useSyncExternalStore(environments.subscribe, environments.getSnapshot);
}

export function useEnvironment(key: string | null): EnvironmentView | null {
  const all = useEnvironments();

  return all.find((environment) => environment.key === key) ?? null;
}
