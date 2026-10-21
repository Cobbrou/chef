import type { CommandScope } from "@chef/protocol";

import {
  type Device,
  type ListenerSettings,
  type PairingOffer,
  type PairingStarted,
  type RemoteAccess,
  type RemoteAccessEvent,
  type RemoteListener,
} from "../model/devices";
import {
  remote04Refusal,
  remote04Supported,
  remote04Unsupported,
  remote04Watch,
  sendRemote04,
} from "./remote-04";

export type RemoteAccessAdapter = {
  load(): Promise<RemoteAccess>;
  watch(
    listener: (event: RemoteAccessEvent) => void,
    pending: () => PairingOffer | null,
  ): () => void;
  enableListener(settings: ListenerSettings): Promise<RemoteListener>;
  disableListener(): Promise<RemoteListener>;
  startPairing(scopes: ReadonlyArray<CommandScope>): Promise<PairingStarted>;
  cancelPairing(pairingId: string): Promise<void>;
  renameDevice(deviceId: string, name: string): Promise<ReadonlyArray<Device>>;
  revokeDevice(deviceId: string): Promise<ReadonlyArray<Device>>;
};

async function supported(): Promise<void> {
  if (!(await remote04Supported()).pairing) throw remote04Refusal();
}

async function load(): Promise<RemoteAccess> {
  const capabilities = await remote04Supported();

  if (!capabilities.pairing) return remote04Unsupported(capabilities.tcpListener);
  const reply = await sendRemote04({ type: "remote-access" }, "remote-access");

  return {
    supported: true,
    listener: reply.listener,
    offers: reply.offers,
    devices: reply.devices,
  };
}

export const remoteAccess: RemoteAccessAdapter = {
  load,
  watch: (listener, pending) => remote04Watch(load, listener, pending),
  enableListener: async (settings) => {
    await supported();

    return (
      await sendRemote04(
        {
          type: "enable-remote-listener",
          host: settings.host,
          port: settings.port,
          publicUrl: settings.publicUrl,
        },
        "remote-listener",
      )
    ).listener;
  },
  disableListener: async () => {
    await supported();

    return (await sendRemote04({ type: "disable-remote-listener" }, "remote-listener")).listener;
  },
  startPairing: async (scopes) => {
    await supported();
    const reply = await sendRemote04({ type: "start-pairing", scopes }, "pairing-started");

    return { offer: reply.offer, shortCode: reply.shortCode, link: reply.link };
  },
  cancelPairing: async (pairingId) => {
    await supported();
    await sendRemote04({ type: "cancel-pairing", pairingId }, "pairing-offers");
  },
  renameDevice: async (deviceId, name) => {
    await supported();

    return (await sendRemote04({ type: "rename-device", deviceId, name }, "devices")).devices;
  },
  revokeDevice: async (deviceId) => {
    await supported();

    return (await sendRemote04({ type: "revoke-device", deviceId }, "devices")).devices;
  },
};
