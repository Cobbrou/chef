import {
  EnvironmentConnection,
  type HelloReply,
  type TransportState,
} from "@chef/client-runtime/connection";
import { parseOverlayDomains, routeSendsTokenInClear } from "@chef/client-runtime/links";
import {
  pairingTarget,
  pairWithSecret,
  PairingFailed,
  type PairingOptions,
  previewPairing,
} from "@chef/client-runtime/pairing";
import type { Machine } from "@chef/domain";
import type { CommandScope, DevicePlatform, PairingNetwork } from "@chef/protocol";
import { Platform } from "react-native";

import { clientVersion, environments, type EnvironmentView } from "./environments";
import {
  type EnvironmentAccess,
  environmentAccess,
  failureOfPairing,
  PairingError,
} from "./pairing-failure";
import {
  credentialText,
  networkOf,
  type PairingCredential,
  type PairingTarget,
} from "./pairing-input";

export const overlayDomains = parseOverlayDomains(process.env.EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS);

export const reachTimeoutSeconds = 10;

export type PairingPreview = {
  readonly target: PairingTarget;
  readonly machine: Machine;
  readonly url: string;
  readonly network: PairingNetwork;
  readonly scopes: ReadonlyArray<CommandScope>;
  readonly deviceName: string | null;
  readonly expiresAt: string | null;
  readonly registersDevice: boolean;
};

export type PairedEnvironment = {
  readonly key: string | null;
  readonly machine: Machine;
  readonly url: string;
  readonly network: PairingNetwork;
  readonly scopes: ReadonlyArray<CommandScope>;
  readonly usedCode: boolean;
};

export type PairingApi = {
  readonly preview: (target: PairingTarget) => Promise<PairingPreview>;
  readonly pair: (preview: PairingPreview, deviceName: string) => Promise<PairedEnvironment>;
  readonly access: (environment: EnvironmentView) => EnvironmentAccess;
};

export function defaultDeviceName(): string {
  if (Platform.OS === "ios") return Platform.isPad ? "iPad" : "iPhone";
  if (Platform.OS === "android") return "Android phone";

  return "Web browser";
}

function deviceOs(): DevicePlatform["os"] {
  switch (Platform.OS) {
    case "ios":
    case "android":
    case "macos":
    case "windows":
    case "web":
      return Platform.OS;
    default:
      return "other";
  }
}

function deviceModel(): string | undefined {
  if (Platform.OS === "ios") return Platform.isPad ? "iPad" : "iPhone";
  if (Platform.OS === "android") return Platform.constants.Model || undefined;

  return undefined;
}

export function devicePlatform(): DevicePlatform {
  const model = deviceModel();
  const platform: { -readonly [Key in keyof DevicePlatform]: DevicePlatform[Key] } = {
    os: deviceOs(),
  };

  if (Platform.OS !== "web") platform.osVersion = String(Platform.Version).slice(0, 64);
  if (model) platform.model = model.slice(0, 128);

  return platform;
}

function probeToken(target: PairingTarget, token: string): Promise<HelloReply> {
  const { promise, resolve, reject } = Promise.withResolvers<HelloReply>();
  const settle = (outcome: () => void) => {
    clearTimeout(timer);
    connection.stop();
    outcome();
  };

  const connection = new EnvironmentConnection({
    route: { url: target.url, token },
    client: { kind: "mobile", version: clientVersion },
    onState: (state: TransportState, detail) => {
      if (state === "connected" && connection.hello) {
        const hello = connection.hello;
        settle(() => resolve(hello));
      } else if (state === "unauthorized" || state === "revoked")
        settle(() => reject(new PairingError({ kind: "refused", target })));
      else if (state === "offline")
        settle(() => reject(new PairingError({ kind: "unreachable", target, timedOut: false })));
      else if (state === "incompatible")
        settle(() => reject(new PairingError({ kind: "incompatible", detail: detail ?? "" })));
    },
  });

  const timer = setTimeout(
    () => settle(() => reject(new PairingError({ kind: "unreachable", target, timedOut: true }))),
    reachTimeoutSeconds * 1000,
  );

  connection.start();

  return promise;
}

const pairingOptions: PairingOptions = {
  client: { kind: "mobile", version: clientVersion },
  overlayDomains,
};

function oneTimeSecret(credential: PairingCredential): string | null {
  if (credential.kind === "secret") return credential.secret;
  if (credential.kind === "code") return credential.code;

  return null;
}

function failed(cause: unknown, target: PairingTarget, machineName: string | null): Error {
  if (cause instanceof PairingFailed)
    return new PairingError(failureOfPairing(cause, target, machineName));

  return cause instanceof Error ? cause : new Error("Pairing failed.");
}

function withinReach<Value>(work: Promise<Value>, target: PairingTarget): Promise<Value> {
  const { promise, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => reject(new PairingError({ kind: "unreachable", target, timedOut: true })),
    reachTimeoutSeconds * 1000,
  );

  return Promise.race([work, promise]).finally(() => clearTimeout(timer));
}

async function previewCode(target: PairingTarget, secret: string): Promise<PairingPreview> {
  const runtimeTarget = pairingTarget(target.url, secret);

  if (!runtimeTarget)
    throw new PairingError({ kind: "failed", detail: "This code isn't a Chef pairing code." });

  const preview = await withinReach(previewPairing(runtimeTarget, pairingOptions), target).catch(
    (cause: unknown) => {
      throw failed(cause, target, null);
    },
  );

  return {
    target,
    machine: preview.machine,
    url: preview.url,
    network: preview.network,
    scopes: preview.scopes,
    deviceName: preview.deviceName,
    expiresAt: preview.expiresAt,
    registersDevice: true,
  };
}

async function pairWithCode(
  preview: PairingPreview,
  deviceName: string,
): Promise<PairedEnvironment> {
  const runtimeTarget = pairingTarget(
    preview.target.url,
    credentialText(preview.target.credential),
  );

  if (!runtimeTarget)
    throw new PairingError({ kind: "failed", detail: "This code isn't a Chef pairing code." });

  const paired = await pairWithSecret(runtimeTarget, {
    ...pairingOptions,
    deviceName,
    platform: devicePlatform(),
  }).catch((cause: unknown) => {
    throw failed(cause, preview.target, preview.machine.name);
  });

  const key = await environments.add(paired.route, paired.machine.name);

  return {
    key,
    machine: paired.machine,
    url: paired.route.url,
    network: preview.network,
    scopes: paired.device.scopes,
    usedCode: true,
  };
}

export const pairingApi: PairingApi = {
  preview: async (target) => {
    if (routeSendsTokenInClear(target, overlayDomains))
      throw new PairingError({ kind: "unsafe-address", target });

    const secret = oneTimeSecret(target.credential);

    if (secret !== null) return previewCode(target, secret);

    const token = target.credential.kind === "token" ? target.credential.token : "";
    const hello = await probeToken(target, token);

    return {
      target,
      machine: hello.machine,
      url: target.url,
      network: networkOf(target.url, overlayDomains),
      scopes: hello.scopes,
      deviceName: null,
      expiresAt: null,
      registersDevice: false,
    };
  },

  pair: async (preview, deviceName) => {
    const { credential } = preview.target;

    if (credential.kind !== "token") return pairWithCode(preview, deviceName);

    const key = await environments.add(
      { url: preview.url, token: credential.token },
      preview.machine.name,
    );

    return {
      key,
      machine: preview.machine,
      url: preview.url,
      network: preview.network,
      scopes: preview.scopes,
      usedCode: false,
    };
  },

  access: environmentAccess,
};
