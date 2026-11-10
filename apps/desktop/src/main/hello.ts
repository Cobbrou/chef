import {
  compatibleProtocol,
  type DaemonEnvironment,
  decodeHelloVersion,
  decodeResponse,
  protocolVersion,
} from "@chef/protocol";
import { Option } from "effect";

export type HelloOutcome =
  | { readonly kind: "ready"; readonly environment: DaemonEnvironment | null }
  | { readonly kind: "incompatible"; readonly message: string; readonly superseded: boolean };

export class IncompatibleDaemon extends Error {
  override readonly name = "IncompatibleDaemon";
}

export class SupersededDaemon extends Error {
  override readonly name = "SupersededDaemon";
}

export function helloOutcome(data: string): HelloOutcome {
  const message = JSON.parse(data);
  const version = decodeHelloVersion(message);

  if (Option.isSome(version) && !compatibleProtocol(version.value.protocolVersion))
    return {
      kind: "incompatible",
      message: `Chef's local service speaks protocol ${version.value.protocolVersion}, but this app speaks protocol ${protocolVersion}. Quit Chef, stop the other service, then reopen Chef.`,
      superseded:
        version.value.protocolVersion < protocolVersion && Object(message).managed !== true,
    };

  const reply = decodeResponse(message);

  if (reply.type === "error") return { kind: "ready", environment: null };
  if (reply.type !== "hello") throw new Error(`Unexpected ${reply.type} reply to hello`);

  const { id: _id, type: _type, ...environment } = reply;

  return { kind: "ready", environment };
}

function versionParts(version: string): ReadonlyArray<number> {
  return (/^\d+(?:\.\d+)*/.exec(version)?.[0] ?? "0").split(".").map(Number);
}

export function daemonOutdated(daemonVersion: string, appVersion: string): boolean {
  const daemon = versionParts(daemonVersion);
  const desktop = versionParts(appVersion);

  for (let index = 0; index < Math.max(daemon.length, desktop.length); index += 1) {
    const difference = (daemon[index] ?? 0) - (desktop[index] ?? 0);

    if (difference !== 0) return difference < 0;
  }

  return false;
}

// SAFETY: updating Chef replaces the app while the daemon it started keeps running the previous release. That daemon is Chef's to replace; a managed one belongs to whoever runs it, and a newer one to a newer app.
export function supersededDaemon(outcome: HelloOutcome, appVersion: string): boolean {
  if (outcome.kind === "incompatible") return outcome.superseded;

  return (
    outcome.environment !== null &&
    !outcome.environment.managed &&
    daemonOutdated(outcome.environment.daemonVersion, appVersion)
  );
}
