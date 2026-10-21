import type { CommandScope } from "@chef/protocol";

import { PairingError, type PairingApi, type PairingPreview } from "./pairing";
import type { PairingTarget } from "./pairing-input";

const machine = { id: "fixture-mac", name: "mac-maison", platform: "darwin" } as const;

const scenarios: Readonly<Record<string, ReadonlyArray<CommandScope> | "expired" | "unreachable">> =
  {
    "7KQM-4XPD": ["read", "operate"],
    "7KQM-7ERM": ["read", "operate", "terminal"],
    "7KQM-0000": "expired",
    "DEAD-0000": "unreachable",
  };

function scenarioOf(target: PairingTarget) {
  const { credential } = target;
  const key = credential.kind === "code" ? credential.code : null;

  return key ? scenarios[key] : undefined;
}

export function fixturePairingApi(live: PairingApi): PairingApi {
  const revokedAt = new Map<string, string>();

  return {
    preview: async (target): Promise<PairingPreview> => {
      const scenario = scenarioOf(target);

      if (scenario === undefined) return live.preview(target);
      if (scenario === "expired")
        throw new PairingError({ kind: "code-unusable", machineName: machine.name });

      if (scenario === "unreachable")
        throw new PairingError({ kind: "unreachable", target, timedOut: true });

      return {
        target,
        machine,
        url: target.url,
        network: "overlay-netbird",
        scopes: scenario,
        deviceName: null,
        expiresAt: new Date(Date.now() + 277_000).toISOString(),
        registersDevice: true,
      };
    },

    pair: async (preview, deviceName) => {
      if (scenarioOf(preview.target) === undefined) return live.pair(preview, deviceName);

      return {
        key: null,
        machine: preview.machine,
        url: preview.url,
        network: preview.network,
        scopes: preview.scopes,
        usedCode: true,
      };
    },

    access: (environment) => {
      const access = live.access(environment);

      if (access.kind !== "refused") return access;

      const at = revokedAt.get(environment.key) ?? new Date().toISOString();
      revokedAt.set(environment.key, at);

      return { kind: "revoked", at };
    },
  };
}
