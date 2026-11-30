import { HarnessId, type Machine } from "@chef/domain";
import {
  type Capabilities,
  type CommandScope,
  type HelloReply,
  type InstanceAuth,
  protocolVersion,
  requestPayloadLimit,
} from "@chef/protocol";

import { EngineRegistry } from "../engines/registry";
import { daemonVersion } from "../shared/version";

export function capabilities(tcpListening: boolean): Capabilities {
  const engines = HarnessId.literals.filter((harness) => EngineRegistry.find(harness) !== null);

  return {
    ...Object.fromEntries(engines.map((harness) => [`engine:${harness}`, true])),
    hello: true,
    "command-scopes": true,
    "thread-replay": true,
    "terminal-replay": true,
    "agent-account-login": true,
    "request-payload-limit": requestPayloadLimit,
    "tcp-listener": tcpListening,
    "ws-ticket": tcpListening,
    pairing: true,
    "listener-control": true,
  };
}

// SAFETY: sign-up is open unless the host sets CHEF_SIGN_UP_DISABLED=1; clients read this before anyone signs in.
export function instanceAuth(environment: NodeJS.ProcessEnv): InstanceAuth {
  return {
    signUp: environment.CHEF_SIGN_UP_DISABLED !== "1",
    methods: [{ type: "password" }],
  };
}

export function helloReply(
  id: string,
  machine: Machine,
  tcpListening: boolean,
  scopes: ReadonlyArray<CommandScope>,
  environment: NodeJS.ProcessEnv,
): HelloReply {
  return {
    id,
    type: "hello",
    protocolVersion,
    daemonVersion,
    environmentId: machine.id,
    machine,
    capabilities: capabilities(tcpListening),
    managed: environment.CHEF_DAEMON_MANAGED === "1",
    scopes,
    auth: instanceAuth(environment),
  };
}
