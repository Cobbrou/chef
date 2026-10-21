import type { Command, CommandScope } from "@chef/protocol";
import { Option, Schema } from "effect";

import {
  type Device,
  type PairingOffer,
  pairingChangeFromPoll,
  type RemoteAccess,
  RemoteAccessError,
  type RemoteAccessEvent,
  type RemoteAccessErrorCode,
  unsupportedMessage,
} from "../model/devices";

const Scope = Schema.Literals(["read", "operate", "git", "terminal", "admin"]);

const DeviceWire = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  scopes: Schema.Array(Scope),
  clientKind: Schema.NullOr(Schema.Literals(["desktop", "mobile", "cli"])),
  platform: Schema.NullOr(
    Schema.Struct({
      os: Schema.Literals(["ios", "android", "macos", "windows", "linux", "web", "other"]),
      osVersion: Schema.optional(Schema.String),
      model: Schema.optional(Schema.String),
    }),
  ),
  createdAt: Schema.String,
  lastSeenAt: Schema.NullOr(Schema.String),
  lastSeenIp: Schema.NullOr(Schema.String),
  online: Schema.Boolean,
});

const Network = Schema.NullOr(Schema.Literals(["tailscale", "netbird"]));

const ListenerWire = Schema.Struct({
  state: Schema.Literals(["off", "listening", "unreachable"]),
  unreachableSince: Schema.NullOr(Schema.String),
  host: Schema.NullOr(Schema.String),
  port: Schema.NullOr(Schema.Int),
  publicUrl: Schema.NullOr(Schema.String),
  url: Schema.NullOr(Schema.String),
  source: Schema.NullOr(Schema.Literals(["env", "settings"])),
  saved: Schema.NullOr(
    Schema.Struct({
      host: Schema.String,
      port: Schema.Int,
      publicUrl: Schema.NullOr(Schema.String),
      enabled: Schema.Boolean,
    }),
  ),
  staticToken: Schema.Boolean,
  candidates: Schema.Array(
    Schema.Struct({
      host: Schema.String,
      kind: Schema.Literals(["loopback", "overlay", "lan"]),
      network: Network,
      interfaceName: Schema.NullOr(Schema.String),
      label: Schema.String,
      domain: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
  since: Schema.optional(Schema.NullOr(Schema.String)),
  network: Schema.optional(Network),
});

const OfferWire = Schema.Struct({
  id: Schema.String,
  deviceName: Schema.NullOr(Schema.String),
  scopes: Schema.Array(Scope),
  url: Schema.String,
  network: Schema.Literals([
    "overlay-tailscale",
    "overlay-netbird",
    "overlay",
    "loopback-proxy",
    "localhost",
    "other",
  ]),
  createdAt: Schema.String,
  expiresAt: Schema.String,
});

const ErrorCodeWire = Schema.Literals([
  "pairing-expired",
  "pairing-used",
  "pairing-cancelled",
  "pairing-locked",
  "device-unknown",
  "listener-disabled",
  "address-not-allowed",
  "unsafe-address",
  "port-in-use",
  "env-override",
  "invalid-url",
]);

const ReplyWire = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("error"),
    message: Schema.String,
    code: Schema.optional(Schema.String),
    details: Schema.optional(
      Schema.Struct({
        kind: Schema.Literal("port-in-use"),
        host: Schema.String,
        port: Schema.Int,
        pid: Schema.NullOr(Schema.Int),
        processName: Schema.NullOr(Schema.String),
      }),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("remote-access"),
    listener: ListenerWire,
    offers: Schema.Array(OfferWire),
    devices: Schema.Array(DeviceWire),
  }),
  Schema.Struct({ type: Schema.Literal("remote-listener"), listener: ListenerWire }),
  Schema.Struct({
    type: Schema.Literal("pairing-started"),
    offer: OfferWire,
    shortCode: Schema.String,
    link: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("pairing-offers"), offers: Schema.Array(OfferWire) }),
  Schema.Struct({ type: Schema.Literal("devices"), devices: Schema.Array(DeviceWire) }),
]);

type ReplyWire = typeof ReplyWire.Type;

export type Remote04Command =
  | { readonly type: "remote-access" }
  | {
      readonly type: "enable-remote-listener";
      readonly host: string;
      readonly port: number;
      readonly publicUrl: string | null;
    }
  | { readonly type: "disable-remote-listener" }
  | { readonly type: "start-pairing"; readonly scopes: ReadonlyArray<CommandScope> }
  | { readonly type: "cancel-pairing"; readonly pairingId: string }
  | { readonly type: "rename-device"; readonly deviceId: string; readonly name: string }
  | { readonly type: "revoke-device"; readonly deviceId: string };

const decodeErrorCode = Schema.decodeUnknownOption(ErrorCodeWire);

// SAFETY: remote-04 commands are not in this branch's Command union yet; the preload bridge forwards any typed command object unchanged and the reply is decoded by ReplyWire.
function travelsAsCommand(command: Remote04Command): command is Remote04Command & Command {
  return typeof command.type === "string";
}

function isReply<Type extends ReplyWire["type"]>(
  reply: ReplyWire,
  expected: Type,
): reply is Extract<ReplyWire, { type: Type }> {
  return reply.type === expected;
}

export async function sendRemote04<Type extends Exclude<ReplyWire["type"], "error">>(
  command: Remote04Command,
  expected: Type,
): Promise<Extract<ReplyWire, { type: Type }>> {
  if (!travelsAsCommand(command)) throw new Error("Unexpected command for the local service");
  const raw: unknown = await window.chef.request(command);
  const reply = Schema.decodeUnknownSync(ReplyWire)(raw);

  if (reply.type === "error")
    throw new RemoteAccessError(
      reply.message,
      Option.getOrUndefined(decodeErrorCode(reply.code)),
      reply.details,
    );

  if (!isReply(reply, expected)) throw new Error("Unexpected response from the local service");

  return reply;
}

export async function remote04Supported(): Promise<{
  pairing: boolean;
  tcpListener: boolean;
}> {
  const state = await window.chef.connectionState();
  const capabilities = state.environment?.capabilities ?? {};

  return {
    pairing: capabilities.pairing === true,
    tcpListener: capabilities["tcp-listener"] === true,
  };
}

export function remote04Unsupported(tcpListener: boolean): RemoteAccess {
  return {
    supported: false,
    listener: {
      state: tcpListener ? "listening" : "off",
      unreachableSince: null,
      host: null,
      port: null,
      publicUrl: null,
      url: null,
      source: tcpListener ? "env" : null,
      saved: null,
      staticToken: tcpListener,
      candidates: [],
    },
    offers: [],
    devices: [],
  };
}

export function remote04Refusal(): RemoteAccessError {
  return new RemoteAccessError(unsupportedMessage, "unsupported" satisfies RemoteAccessErrorCode);
}

const remote04PollMs = 1500;

export function remote04Watch(
  load: () => Promise<RemoteAccess>,
  listener: (event: RemoteAccessEvent) => void,
  pending: () => PairingOffer | null,
): () => void {
  let devices: ReadonlyArray<Device> | null = null;
  let stopped = false;
  let timer: number | undefined;

  const poll = async () => {
    const offer = pending();
    const polled = await load().then(
      (access): RemoteAccessEvent => ({ type: "remote-access", access }),
      (cause: unknown): RemoteAccessEvent => ({
        type: "failed",
        message: cause instanceof Error ? cause.message : "The request failed. Try again.",
      }),
    );

    if (stopped) return;

    if (polled.type !== "remote-access") listener(polled);
    else {
      const { access } = polled;
      const change =
        offer && devices ? pairingChangeFromPoll(offer, devices, access, Date.now()) : null;

      devices = access.devices;
      listener({ type: "remote-access", access });

      if (change) listener({ type: "pairing-changed", change });
      if (!access.supported) return;
    }

    timer = window.setTimeout(() => void poll(), remote04PollMs);
  };

  const unsubscribe = window.chef.onConnectionChange(() => {
    window.clearTimeout(timer);
    void poll();
  });

  void poll();

  return () => {
    stopped = true;
    window.clearTimeout(timer);
    unsubscribe();
  };
}
