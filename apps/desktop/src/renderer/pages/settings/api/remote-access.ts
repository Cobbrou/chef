import type { CommandScope } from "@chef/protocol";

import { desktop, RequestError } from "../../../shared/api";
import {
  type Device,
  type ListenerSettings,
  type PairingStarted,
  type RemoteAccess,
  RemoteAccessError,
  type RemoteAccessEvent,
  type RemoteListener,
  unsupportedMessage,
} from "../model/devices";

export type RemoteAccessAdapter = {
  load(): Promise<RemoteAccess>;
  watch(listener: (event: RemoteAccessEvent) => void): () => void;
  readListener(): Promise<RemoteListener>;
  enableListener(settings: ListenerSettings): Promise<RemoteListener>;
  disableListener(): Promise<RemoteListener>;
  startPairing(scopes: ReadonlyArray<CommandScope>): Promise<PairingStarted>;
  cancelPairing(pairingId: string): Promise<void>;
  renameDevice(deviceId: string, name: string): Promise<ReadonlyArray<Device>>;
  revokeDevice(deviceId: string): Promise<ReadonlyArray<Device>>;
};

const offline: RemoteListener = {
  state: "off",
  unreachableSince: null,
  host: null,
  port: null,
  publicUrl: null,
  url: null,
  source: null,
  saved: null,
  staticToken: false,
  candidates: [],
};

async function daemonPairs(): Promise<{ pairing: boolean; tcpListener: boolean }> {
  const capabilities = (await desktop.connectionState()).environment?.capabilities;

  return {
    pairing: capabilities === undefined || capabilities.pairing === true,
    tcpListener: capabilities?.["tcp-listener"] === true,
  };
}

async function call<Value>(work: () => Promise<Value>): Promise<Value> {
  if (!(await daemonPairs()).pairing)
    throw new RemoteAccessError(unsupportedMessage, "unsupported");

  return work().catch((cause: unknown) => {
    if (cause instanceof RequestError)
      throw new RemoteAccessError(cause.message, cause.code, cause.details);

    throw cause;
  });
}

async function load(): Promise<RemoteAccess> {
  const daemon = await daemonPairs();

  if (!daemon.pairing)
    return {
      supported: false,
      listener: daemon.tcpListener
        ? { ...offline, state: "listening", source: "env", staticToken: true }
        : offline,
      offers: [],
      devices: [],
    };

  return { supported: true, ...(await call(desktop.remoteAccess)) };
}

function watch(listener: (event: RemoteAccessEvent) => void): () => void {
  let stopped = false;

  const reload = () =>
    void load().then(
      (access) => {
        if (!stopped) listener({ type: "remote-access", access });
      },
      (cause: unknown) => {
        if (!stopped)
          listener({
            type: "failed",
            message: cause instanceof Error ? cause.message : "The request failed. Try again.",
          });
      },
    );

  const unsubscribePushes = desktop.onRemoteAccessChange((push) => {
    if (push.type === "remote-listener-changed")
      listener({ type: "listener-changed", listener: push.listener });
    else if (push.type === "devices-changed")
      listener({ type: "devices-changed", devices: push.devices });
    else listener({ type: "pairing-changed", change: push.change });
  });

  const unsubscribeConnection = desktop.onConnectionChange(reload);

  reload();

  return () => {
    stopped = true;
    unsubscribePushes();
    unsubscribeConnection();
  };
}

export const remoteAccess: RemoteAccessAdapter = {
  load,
  watch,
  readListener: () => call(desktop.remoteListener),
  enableListener: (settings) => call(() => desktop.enableRemoteListener(settings)),
  disableListener: () => call(desktop.disableRemoteListener),
  startPairing: (scopes) => call(() => desktop.startPairing(scopes)),
  cancelPairing: async (pairingId) => {
    await call(() => desktop.cancelPairing(pairingId));
  },
  renameDevice: (deviceId, name) => call(() => desktop.renameDevice(deviceId, name)),
  revokeDevice: (deviceId) => call(() => desktop.revokeDevice(deviceId)),
};
