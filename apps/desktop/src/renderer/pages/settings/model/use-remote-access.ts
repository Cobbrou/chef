import { useCallback, useEffect, useRef, useState } from "react";

import { remoteAccess, type RemoteAccessAdapter } from "../api/remote-access";
import type { Device, PairingChange, PairingOffer, RemoteAccess, RemoteListener } from "./devices";

export type RemoteAccessLoad =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "ready"; readonly access: RemoteAccess };

export function useRemoteAccess(adapter: RemoteAccessAdapter = remoteAccess) {
  const [load, setLoad] = useState<RemoteAccessLoad>({ status: "loading" });
  const pending = useRef<PairingOffer | null>(null);
  const pairingListener = useRef<((change: PairingChange) => void) | null>(null);

  useEffect(
    () =>
      adapter.watch(
        (event) => {
          if (event.type === "remote-access") setLoad({ status: "ready", access: event.access });
          else if (event.type === "pairing-changed") pairingListener.current?.(event.change);
          else
            setLoad((previous) =>
              previous.status === "ready" ? previous : { status: "failed", message: event.message },
            );
        },
        () => pending.current,
      ),
    [adapter],
  );

  const applyListener = useCallback((listener: RemoteListener) => {
    setLoad((previous) =>
      previous.status === "ready"
        ? { ...previous, access: { ...previous.access, listener } }
        : previous,
    );
  }, []);

  const applyDevices = useCallback((devices: ReadonlyArray<Device>) => {
    setLoad((previous) =>
      previous.status === "ready"
        ? { ...previous, access: { ...previous.access, devices } }
        : previous,
    );
  }, []);

  const trackPairing = useCallback(
    (offer: PairingOffer | null, listener: ((change: PairingChange) => void) | null) => {
      pending.current = offer;
      pairingListener.current = listener;
    },
    [],
  );

  return { load, adapter, applyListener, applyDevices, trackPairing };
}
