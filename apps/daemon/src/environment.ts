import { hostname } from "node:os";

import { HarnessId } from "@chef/domain";
import {
  type Capabilities,
  CommandScope,
  type HelloReply,
  protocolVersion,
  requestPayloadLimit,
} from "@chef/protocol";

import packageJson from "../package.json" with { type: "json" };
import { EngineRegistry } from "./engines/EngineRegistry";

export const daemonVersion = packageJson.version;

// A feature a client may rely on is listed here; an absent key means unsupported.
export function capabilities(): Capabilities {
  const engines = HarnessId.literals.filter((harness) => EngineRegistry.find(harness) !== null);

  return {
    ...Object.fromEntries(engines.map((harness) => [`engine:${harness}`, true])),
    "conversation-replay": true,
    "terminal-replay": true,
    "agent-account-login": true,
    "request-payload-limit": requestPayloadLimit,
  };
}

export function helloReply(
  id: string,
  machineId: string,
  environment: NodeJS.ProcessEnv,
): HelloReply {
  return {
    id,
    type: "hello",
    protocolVersion,
    daemonVersion,
    environmentId: machineId,
    machine: { id: machineId, name: hostname(), platform: process.platform },
    capabilities: capabilities(),
    managed: environment.CHEF_DAEMON_MANAGED === "1",
    // Per-command scope enforcement comes later; until then every connection is fully trusted.
    scopes: CommandScope.literals,
  };
}
