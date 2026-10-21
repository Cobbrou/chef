import { hostname } from "node:os";

import { HarnessId } from "@chef/domain";
import {
  type Capabilities,
  type CommandScope,
  type HelloReply,
  protocolVersion,
  requestPayloadLimit,
} from "@chef/protocol";

import packageJson from "../package.json" with { type: "json" };
import { EngineRegistry } from "./engines/EngineRegistry";
import type { RemoteListenerConfig } from "./remote";

export const daemonVersion = packageJson.version;

// A feature a client may rely on is listed here; an absent key means unsupported.
export function capabilities(remote: RemoteListenerConfig | null): Capabilities {
  const engines = HarnessId.literals.filter((harness) => EngineRegistry.find(harness) !== null);

  return {
    ...Object.fromEntries(engines.map((harness) => [`engine:${harness}`, true])),
    hello: true,
    "command-scopes": true,
    "conversation-replay": true,
    "terminal-replay": true,
    "agent-account-login": true,
    "request-payload-limit": requestPayloadLimit,
    "tcp-listener": remote !== null,
    "ws-ticket": remote !== null,
  };
}

export function helloReply(
  id: string,
  machineId: string,
  remote: RemoteListenerConfig | null,
  scopes: ReadonlyArray<CommandScope>,
  environment: NodeJS.ProcessEnv,
): HelloReply {
  return {
    id,
    type: "hello",
    protocolVersion,
    daemonVersion,
    environmentId: machineId,
    machine: { id: machineId, name: hostname(), platform: process.platform },
    capabilities: capabilities(remote),
    // Only a supervisor (systemd, launchd) sets this; a desktop-spawned daemon stays unmanaged.
    managed: environment.CHEF_DAEMON_MANAGED === "1",
    scopes,
  };
}
