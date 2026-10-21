import {
  EnvironmentConnection,
  type HelloReply,
  type TransportState,
} from "@chef/client-runtime/connection";
import { parseOverlayDomains, routeSendsTokenInClear } from "@chef/client-runtime/links";
import type { Machine } from "@chef/domain";
import type { CommandScope } from "@chef/protocol";
import { Platform } from "react-native";

import { clientVersion, environments, type EnvironmentView } from "./environments";
import {
  networkOf,
  type PairingCredential,
  type PairingNetwork,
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

export type PairingFailure =
  | { readonly kind: "unsafe-address"; readonly target: PairingTarget }
  | { readonly kind: "unreachable"; readonly target: PairingTarget; readonly timedOut: boolean }
  | { readonly kind: "code-unusable"; readonly machineName: string | null }
  | { readonly kind: "refused"; readonly target: PairingTarget }
  | { readonly kind: "codes-unsupported"; readonly target: PairingTarget }
  | { readonly kind: "incompatible"; readonly detail: string }
  | { readonly kind: "failed"; readonly detail: string };

export class PairingError extends Error {
  override readonly name = "PairingError";

  constructor(readonly failure: PairingFailure) {
    super(failure.kind);
  }
}

export function pairingFailure(cause: unknown): PairingFailure {
  if (cause instanceof PairingError) return cause.failure;

  return { kind: "failed", detail: cause instanceof Error ? cause.message : "Pairing failed." };
}

export type EnvironmentAccess =
  | { readonly kind: "ok" }
  | { readonly kind: "refused" }
  | { readonly kind: "revoked"; readonly at: string | null };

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
      } else if (state === "unauthorized")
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

async function todoRemote04PreviewOneTimeCode(target: PairingTarget): Promise<PairingPreview> {
  throw new PairingError({ kind: "codes-unsupported", target });
}

async function todoRemote04PairWithOneTimeCode(
  preview: PairingPreview,
): Promise<PairedEnvironment> {
  throw new PairingError({ kind: "codes-unsupported", target: preview.target });
}

function todoRemote04RevokedAccess(environment: EnvironmentView): EnvironmentAccess | null {
  const state: string = environment.state;

  return state === "revoked" ? { kind: "revoked", at: null } : null;
}

function oneTimeSecret(credential: PairingCredential): string | null {
  if (credential.kind === "secret") return credential.secret;
  if (credential.kind === "code") return credential.code;

  return null;
}

export const livePairingApi: PairingApi = {
  preview: async (target) => {
    if (routeSendsTokenInClear({ url: target.url, token: "" }, overlayDomains))
      throw new PairingError({ kind: "unsafe-address", target });

    const secret = oneTimeSecret(target.credential);

    if (secret !== null) return todoRemote04PreviewOneTimeCode(target);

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

  pair: async (preview) => {
    const { credential } = preview.target;

    if (credential.kind !== "token") return todoRemote04PairWithOneTimeCode(preview);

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

  access: (environment) => {
    const revoked = todoRemote04RevokedAccess(environment);

    if (revoked) return revoked;
    if (environment.state === "unauthorized") return { kind: "refused" };

    return { kind: "ok" };
  },
};
