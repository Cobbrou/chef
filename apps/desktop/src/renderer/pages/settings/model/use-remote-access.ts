import { useCallback, useEffect, useRef, useState } from "react";

import { remoteAccess, type RemoteAccessAdapter } from "../api/remote-access";
import {
  type Device,
  offersAfter,
  type PairingChange,
  type RemoteAccess,
  type RemoteListener,
} from "./devices";

export type RemoteAccessLoad =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "ready"; readonly access: RemoteAccess };

function update(
  previous: RemoteAccessLoad,
  change: (access: RemoteAccess) => RemoteAccess,
): RemoteAccessLoad {
  return previous.status === "ready" ? { ...previous, access: change(previous.access) } : previous;
}

export function useRemoteAccess(adapter: RemoteAccessAdapter = remoteAccess) {
  const [load, setLoad] = useState<RemoteAccessLoad>({ status: "loading" });
  const pairingListener = useRef<((change: PairingChange) => void) | null>(null);

  useEffect(
    () =>
      adapter.watch((event) => {
        switch (event.type) {
          case "remote-access":
            setLoad({ status: "ready", access: event.access });
            break;
          case "listener-changed":
            setLoad((previous) =>
              update(previous, (access) => ({ ...access, listener: event.listener })),
            );
            break;
          case "devices-changed":
            setLoad((previous) =>
              update(previous, (access) => ({ ...access, devices: event.devices })),
            );
            break;
          case "pairing-changed":
            setLoad((previous) =>
              update(previous, (access) => ({
                ...access,
                offers: offersAfter(access.offers, event.change),
              })),
            );

            pairingListener.current?.(event.change);
            break;
          case "failed":
            setLoad((previous) =>
              previous.status === "ready" ? previous : { status: "failed", message: event.message },
            );
        }
      }),
    [adapter],
  );

  const applyListener = useCallback((listener: RemoteListener) => {
    setLoad((previous) => update(previous, (access) => ({ ...access, listener })));
  }, []);

  const applyDevices = useCallback((devices: ReadonlyArray<Device>) => {
    setLoad((previous) => update(previous, (access) => ({ ...access, devices })));
  }, []);

  const trackPairing = useCallback((listener: ((change: PairingChange) => void) | null) => {
    pairingListener.current = listener;
  }, []);

  return { load, adapter, applyListener, applyDevices, trackPairing };
}
