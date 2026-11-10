import { useSyncExternalStore } from "react";

import { desktop, type AppUpdate } from "../api";

const listeners = new Set<() => void>();
let current: AppUpdate | null = null;
let following = false;

function receive(update: AppUpdate) {
  current = update;

  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  if (!following) {
    following = true;
    desktop.onAppUpdateChange(receive);
    // SAFETY: a change published while this first read is in flight is newer than its answer.
    void desktop.appUpdate().then((update) => {
      if (!current) receive(update);
    });
  }

  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdate(): AppUpdate | null {
  return useSyncExternalStore(subscribe, () => current);
}
