import type { TransportState } from "@chef/client-runtime/connection";
import type { PairingFailed } from "@chef/client-runtime/pairing";

import type { PairingTarget } from "./pairing-input";

export type PairingFailure =
  | { readonly kind: "unsafe-address"; readonly target: PairingTarget }
  | { readonly kind: "unreachable"; readonly target: PairingTarget; readonly timedOut: boolean }
  | { readonly kind: "code-unusable"; readonly machineName: string | null }
  | { readonly kind: "refused"; readonly target: PairingTarget }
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

export function failureOfPairing(
  failed: Pick<PairingFailed, "code" | "message">,
  target: PairingTarget,
  machineName: string | null,
): PairingFailure {
  switch (failed.code) {
    case "pairing-expired":
    case "pairing-used":
    case "pairing-unknown":
    case "pairing-cancelled":
      return { kind: "code-unusable", machineName };
    case "insecure-route":
      return { kind: "unsafe-address", target };
    case "unreachable":
      return { kind: "unreachable", target, timedOut: false };
    case "unauthorized":
      return { kind: "refused", target };
    case "incompatible":
      return { kind: "incompatible", detail: failed.message };
    case "pairing-locked":
    case "invalid-code":
    case "rate-limited":
    case "scope-not-delegable":
    case "failed":
      return { kind: "failed", detail: failed.message };
  }
}

export type EnvironmentAccess =
  | { readonly kind: "ok" }
  | { readonly kind: "refused" }
  | { readonly kind: "revoked"; readonly at: string | null };

export function environmentAccess(environment: {
  readonly state: TransportState;
  readonly stateSince: string | null;
}): EnvironmentAccess {
  if (environment.state === "revoked") return { kind: "revoked", at: environment.stateSince };
  if (environment.state === "unauthorized") return { kind: "refused" };

  return { kind: "ok" };
}
