import type { ElectronApplication } from "playwright";

export type FakeDevice = {
  id: string;
  name: string;
  scopes: string[];
  clientKind: "desktop" | "mobile" | "cli" | null;
  platform: { os: string; osVersion?: string; model?: string } | null;
  createdAt: string;
  lastSeenAt: string | null;
  lastSeenIp: string | null;
  online: boolean;
};

export type FakeListener = {
  state: "off" | "listening" | "unreachable";
  unreachableSince: string | null;
  host: string | null;
  port: number | null;
  publicUrl: string | null;
  url: string | null;
  source: "env" | "settings" | null;
  saved: { host: string; port: number; publicUrl: string | null; enabled: boolean } | null;
  staticToken: boolean;
  candidates: Array<{
    host: string;
    kind: "loopback" | "overlay" | "lan";
    network: "tailscale" | "netbird" | null;
    interfaceName: string | null;
    label: string;
    domain?: string | null;
  }>;
  since?: string | null;
  network?: "tailscale" | "netbird" | null;
};

export type FakeFailure = {
  message: string;
  code?: string;
  details?: {
    kind: "port-in-use";
    host: string;
    port: number;
    pid: number | null;
    processName: string | null;
  };
};

export type FakeRemoteAccess = {
  listener: FakeListener;
  devices: FakeDevice[];
  failures?: Partial<Record<FakeCommand["type"], FakeFailure>>;
  offerAgeMs?: number;
  offerTtlMs?: number;
};

type FakeOffer = {
  id: string;
  deviceName: string | null;
  scopes: string[];
  url: string;
  network: string;
  createdAt: string;
  expiresAt: string;
};

export type FakeCommand =
  | { type: "remote-access" }
  | { type: "enable-remote-listener"; host: string; port: number; publicUrl: string | null }
  | { type: "disable-remote-listener" }
  | { type: "start-pairing"; scopes: string[] }
  | { type: "cancel-pairing"; pairingId: string }
  | { type: "rename-device"; deviceId: string; name: string }
  | { type: "revoke-device"; deviceId: string };

type FakeState = FakeRemoteAccess & { offers: FakeOffer[]; calls: FakeCommand[] };

type FakeScope = typeof globalThis & { chefRemote04?: FakeState };

const remoteTypes: ReadonlyArray<FakeCommand["type"]> = [
  "remote-access",
  "enable-remote-listener",
  "disable-remote-listener",
  "start-pairing",
  "cancel-pairing",
  "rename-device",
  "revoke-device",
];

export const candidates: FakeListener["candidates"] = [
  {
    host: "100.92.41.17",
    kind: "overlay",
    network: "netbird",
    interfaceName: "wt0",
    label: "wt0 (100.92.41.17, NetBird)",
    domain: "netbird.selfhosted",
  },
  { host: "127.0.0.1", kind: "loopback", network: null, interfaceName: null, label: "loopback" },
  { host: "192.168.1.20", kind: "lan", network: null, interfaceName: "en0", label: "en0" },
];

export const listenerOff: FakeListener = {
  state: "off",
  unreachableSince: null,
  host: null,
  port: null,
  publicUrl: null,
  url: null,
  source: null,
  saved: null,
  staticToken: false,
  candidates,
};

export function listenerOn(since: string): FakeListener {
  return {
    ...listenerOff,
    state: "listening",
    host: "100.92.41.17",
    port: 8787,
    url: "http://100.92.41.17:8787",
    source: "settings",
    saved: { host: "100.92.41.17", port: 8787, publicUrl: null, enabled: true },
    since,
    network: "netbird",
  };
}

export async function installRemoteAccess(app: ElectronApplication, initial: FakeRemoteAccess) {
  await app.evaluate(
    ({ BrowserWindow, ipcMain }, { seed, types }) => {
      const registry = Object.getOwnPropertyDescriptor(ipcMain, "_invokeHandlers")?.value;

      if (!(registry instanceof Map))
        throw new Error("Electron no longer exposes its invoke handlers");

      const forward = async (
        channel: string,
        event: Electron.IpcMainInvokeEvent,
        ...args: FakeCommand[]
      ) => registry.get(channel)(event, ...args);

      const state: FakeState = { ...seed, offers: [], calls: [] };
      const scope: FakeScope = globalThis;

      scope.chefRemote04 = state;

      const reply = (command: FakeCommand) => {
        state.calls.push(command);
        const failure = state.failures?.[command.type];

        if (failure) {
          delete state.failures?.[command.type];

          return { id: "fake", type: "error", ...failure };
        }

        const now = Date.now();

        switch (command.type) {
          case "remote-access":
            return {
              id: "fake",
              type: "remote-access",
              listener: state.listener,
              offers: state.offers,
              devices: state.devices,
            };
          case "enable-remote-listener": {
            const { host, port, publicUrl } = command;

            state.listener = {
              ...state.listener,
              state: "listening",
              host,
              port,
              publicUrl,
              url: publicUrl ?? `http://${host}:${port}`,
              source: "settings",
              saved: { host, port, publicUrl, enabled: true },
              since: new Date(now).toISOString(),
              unreachableSince: null,
              network: host.startsWith("100.") ? "netbird" : null,
            };

            return { id: "fake", type: "remote-listener", listener: state.listener };
          }
          case "disable-remote-listener":
            state.listener = {
              ...state.listener,
              state: "off",
              host: null,
              port: null,
              url: null,
              source: null,
              saved: state.listener.saved && { ...state.listener.saved, enabled: false },
            };

            return { id: "fake", type: "remote-listener", listener: state.listener };
          case "start-pairing": {
            const createdAt = now - (state.offerAgeMs ?? 0);
            const url =
              state.listener.publicUrl ?? `http://${state.listener.host}:${state.listener.port}`;

            const secret = "cps_4m3Zr9QeXk2Vt7Lp0bWnYc8HsJd1FgA6";
            const offer: FakeOffer = {
              id: `0b6d1f7e-2a9b-4c55-8d3e-${String(state.calls.length).padStart(12, "0")}`,
              deviceName: null,
              scopes: command.scopes,
              url,
              network: "overlay-netbird",
              createdAt: new Date(createdAt).toISOString(),
              expiresAt: new Date(createdAt + (state.offerTtlMs ?? 300_000)).toISOString(),
            };

            state.offers.push(offer);

            return {
              id: "fake",
              type: "pairing-started",
              offer,
              secret,
              shortCode: "7KQM-4XPD",
              link: `chef://pair?env=${encodeURIComponent(url)}#${secret}`,
            };
          }
          case "cancel-pairing":
            state.offers = state.offers.filter((offer) => offer.id !== command.pairingId);

            return { id: "fake", type: "pairing-offers", offers: state.offers };
          case "rename-device":
            state.devices = state.devices.map((device) =>
              device.id === command.deviceId ? { ...device, name: command.name } : device,
            );

            return { id: "fake", type: "devices", devices: state.devices };
          case "revoke-device":
            state.devices = state.devices.filter((device) => device.id !== command.deviceId);

            return { id: "fake", type: "devices", devices: state.devices };
        }
      };

      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.ipc.handle("chef:command", async (event, command) =>
          types.includes(command.type) ? reply(command) : forward("chef:command", event, command),
        );

        window.webContents.ipc.handle("chef:connection-state", async (event) => {
          const connection = await forward("chef:connection-state", event);

          return {
            ...connection,
            environment: connection.environment && {
              ...connection.environment,
              capabilities: {
                ...connection.environment.capabilities,
                pairing: true,
                "listener-control": true,
              },
            },
          };
        });
      }
    },
    { seed: initial, types: remoteTypes },
  );
}

export async function updateRemoteAccess(
  app: ElectronApplication,
  change: Partial<FakeRemoteAccess>,
) {
  await app.evaluate((_electron, next) => {
    const scope: FakeScope = globalThis;

    if (scope.chefRemote04) Object.assign(scope.chefRemote04, next);
  }, change);
}

export async function scanPendingCode(app: ElectronApplication, device: FakeDevice) {
  await app.evaluate((_electron, paired) => {
    const scope: FakeScope = globalThis;
    const state = scope.chefRemote04;

    if (!state) throw new Error("Remote access is not installed");
    state.offers = [];
    state.devices = [paired, ...state.devices];
  }, device);
}

export async function recordedCommands(app: ElectronApplication): Promise<FakeCommand[]> {
  return app.evaluate(() => {
    const scope: FakeScope = globalThis;

    return (scope.chefRemote04?.calls ?? []).filter((call) => call.type !== "remote-access");
  });
}
