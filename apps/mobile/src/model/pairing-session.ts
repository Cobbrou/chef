import type { EnvironmentRoute } from "@chef/client-runtime/links";
import { openPairing, PairingFailed, type PairingOptions } from "@chef/client-runtime/pairing";
import type { Machine } from "@chef/domain";
import type { CommandScope, DevicePlatform, PairingNetwork } from "@chef/protocol";

import { failureOfPairing, PairingError } from "./pairing-failure";
import type { PairingTarget } from "./pairing-input";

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

export type PairingSession = {
  readonly preview: PairingPreview;
  readonly pair: (deviceName: string) => Promise<PairedEnvironment>;
  readonly close: () => void;
};

export type CodeSessionOptions = {
  readonly pairing: PairingOptions;
  readonly reachMs: number;
  readonly platform: () => DevicePlatform;
  readonly store: (route: EnvironmentRoute, label: string) => Promise<string | null>;
};

function failed(cause: unknown, target: PairingTarget, machineName: string | null): Error {
  if (cause instanceof PairingFailed)
    return new PairingError(failureOfPairing(cause, target, machineName));

  return cause instanceof Error ? cause : new Error("Pairing failed.");
}

function hasExpired(expiresAt: string | null, now: number): boolean {
  return expiresAt !== null && Date.parse(expiresAt) <= now;
}

function withinReach(
  opening: Promise<{ readonly close: () => void }>,
  ms: number,
  late: () => Error,
): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  let settled = false;
  const timer = setTimeout(() => {
    settled = true;
    reject(late());
  }, ms);

  opening.then(
    (session) => {
      if (settled) return session.close();
      settled = true;
      clearTimeout(timer);
      resolve();
    },
    (cause: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(cause);
    },
  );

  return promise;
}

export async function openCodeSession(
  target: PairingTarget,
  secret: string,
  options: CodeSessionOptions,
): Promise<PairingSession> {
  const opening = openPairing({ url: target.url, secret }, options.pairing);

  await withinReach(
    opening,
    options.reachMs,
    () => new PairingError({ kind: "unreachable", target, timedOut: true }),
  ).catch((cause: unknown) => {
    throw failed(cause, target, null);
  });

  const session = await opening;
  const { preview: offered } = session;
  const preview: PairingPreview = {
    target,
    machine: offered.machine,
    url: offered.url,
    network: offered.network,
    scopes: offered.scopes,
    deviceName: offered.deviceName,
    expiresAt: offered.expiresAt,
    registersDevice: true,
  };

  return {
    preview,
    close: session.close,
    pair: async (deviceName) => {
      const paired = await session
        .pair({ deviceName, platform: options.platform() })
        .catch((cause: unknown) => {
          // SAFETY: the daemon closes a pairing connection whose offer expired; the runtime only reports the drop.
          if (
            cause instanceof PairingFailed &&
            cause.code === "unreachable" &&
            hasExpired(offered.expiresAt, Date.now())
          )
            throw new PairingError({ kind: "code-unusable", machineName: offered.machine.name });

          throw failed(cause, target, offered.machine.name);
        });

      const key = await options.store(paired.route, paired.machine.name);

      return {
        key,
        machine: paired.machine,
        url: paired.route.url,
        network: offered.network,
        scopes: paired.device.scopes,
        usedCode: true,
      };
    },
  };
}

export class PairingSessions {
  private live: PairingSession | null = null;
  private generation = 0;

  async open(start: () => Promise<PairingSession>): Promise<PairingSession | null> {
    this.discard();
    const generation = this.generation;
    const session = await start().catch((cause: unknown) => {
      if (generation !== this.generation) return null;

      throw cause;
    });

    if (session === null) return null;

    if (generation !== this.generation) {
      session.close();

      return null;
    }

    this.live = session;

    return session;
  }

  // SAFETY: leaving mid-exchange keeps the connection; the daemon may already hold the device, whose token must be stored.
  async pair(session: PairingSession, deviceName: string): Promise<PairedEnvironment | null> {
    if (this.live === session) this.live = null;
    const generation = this.generation;
    const paired = await session.pair(deviceName).catch((cause: unknown) => {
      if (generation !== this.generation) return null;

      throw cause;
    });

    return generation === this.generation ? paired : null;
  }

  discard(): void {
    this.generation += 1;
    this.live?.close();
    this.live = null;
  }
}
