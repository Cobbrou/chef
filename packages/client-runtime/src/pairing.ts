import type { Machine } from "@chef/domain";
import {
  type ClientKind,
  type Command,
  type CommandScope,
  compatibleProtocol,
  decodeResponse,
  type Device,
  type DevicePlatform,
  ErrorCode,
  isPush,
  normalizeShortCode,
  type PairingPreview,
  pairingSecretPrefix,
  protocolVersion,
  type Reply,
} from "@chef/protocol";
import { Option, Result, Schema } from "effect";

import {
  type EnvironmentRoute,
  type PairingSecretLink,
  routeSendsTokenInClear,
  webSocketUrl,
} from "./links";

export type PairingFailure =
  | Extract<
      ErrorCode,
      | "pairing-unknown"
      | "pairing-expired"
      | "pairing-used"
      | "pairing-cancelled"
      | "pairing-locked"
      | "scope-not-delegable"
      | "rate-limited"
    >
  | "invalid-code"
  | "insecure-route"
  | "unreachable"
  | "unauthorized"
  | "incompatible"
  | "failed";

export class PairingFailed extends Error {
  override readonly name = "PairingFailed";

  constructor(
    message: string,
    readonly code: PairingFailure,
  ) {
    super(message);
  }
}

export type PairingTarget = PairingSecretLink;

export type PairedEnvironment = {
  readonly route: EnvironmentRoute;
  readonly device: Device;
  readonly environmentId: string;
  readonly machine: Machine;
};

export type PairingOptions = {
  readonly client: { readonly kind: ClientKind; readonly version: string };
  readonly overlayDomains?: readonly string[];
  readonly createWebSocket?: (url: string) => WebSocket;
  readonly timeoutMs?: number;
};

export type PairInput = {
  readonly deviceName: string;
  readonly scopes?: ReadonlyArray<CommandScope>;
  readonly platform?: DevicePlatform;
};

export type PairingSession = {
  readonly preview: PairingPreview;
  readonly pair: (input: PairInput) => Promise<PairedEnvironment>;
  readonly close: () => void;
};

const pairingFailures: ReadonlyArray<PairingFailure> = [
  "pairing-unknown",
  "pairing-expired",
  "pairing-used",
  "pairing-cancelled",
  "pairing-locked",
  "scope-not-delegable",
  "rate-limited",
];

const decodeErrorCode = Schema.decodeUnknownOption(ErrorCode);
const decodeTicket = Schema.decodeUnknownOption(Schema.Struct({ ticket: Schema.String }));
const decodeRefusal = Schema.decodeUnknownOption(Schema.Struct({ error: Schema.String }));

function isPairingFailure(value: string): value is PairingFailure {
  return pairingFailures.some((item) => item === value);
}

function failure(code: string | undefined, fallback: PairingFailure): PairingFailure {
  const decoded = Option.getOrUndefined(decodeErrorCode(code));

  return decoded !== undefined && isPairingFailure(decoded) ? decoded : fallback;
}

const messages: Record<PairingFailure, string> = {
  "invalid-code": "Enter the 8-character code shown on the computer, like 7KQM-4XPD.",
  "insecure-route":
    "Plain http is only allowed on localhost or a private overlay network. Use https for this address.",
  unreachable: "Couldn't reach this environment.",
  unauthorized: "The environment refused this pairing code.",
  "rate-limited": "Too many attempts. Wait a minute, then try again.",
  incompatible: "This environment speaks another protocol version. Update Chef on one side.",
  failed: "Pairing failed.",
  "pairing-unknown": "This pairing code isn't known to the environment.",
  "pairing-expired": "This pairing code has expired. Start a new pairing.",
  "pairing-used": "This pairing code was already used. Start a new pairing.",
  "pairing-cancelled": "This pairing was cancelled. Start a new pairing.",
  "pairing-locked": "Too many wrong codes. Start a new pairing on the computer.",
  "scope-not-delegable": "This device asked for more access than the pairing offers.",
};

export function pairingTarget(url: string, secretOrCode: string): PairingTarget | null {
  const value = secretOrCode.trim();

  if (value.startsWith(pairingSecretPrefix)) return { url, secret: value };

  const code = normalizeShortCode(value);

  return code ? { url, secret: code } : null;
}

async function requestTicket(target: PairingTarget): Promise<string> {
  const response = await fetch(`${target.url}/v1/ws-ticket`, {
    method: "POST",
    headers: { Authorization: `Bearer ${target.secret}` },
  }).catch(() => {
    throw new PairingFailed(messages.unreachable, "unreachable");
  });

  const body: unknown = await response.json().catch(() => null);

  if (response.status === 429) throw new PairingFailed(messages["rate-limited"], "rate-limited");

  if (!response.ok) {
    const code = failure(Option.getOrUndefined(decodeRefusal(body))?.error, "unauthorized");

    throw new PairingFailed(messages[code], code);
  }

  return Option.match(decodeTicket(body), {
    onNone: () => {
      throw new PairingFailed(messages.failed, "failed");
    },
    onSome: ({ ticket }) => ticket,
  });
}

export async function openPairing(
  target: PairingTarget,
  options: PairingOptions,
): Promise<PairingSession> {
  if (!target.secret.startsWith(pairingSecretPrefix) && !normalizeShortCode(target.secret))
    throw new PairingFailed(messages["invalid-code"], "invalid-code");

  if (routeSendsTokenInClear(target, options.overlayDomains))
    throw new PairingFailed(messages["insecure-route"], "insecure-route");

  const ticket = await requestTicket(target);
  const create = options.createWebSocket ?? ((address: string) => new WebSocket(address));
  const socket = create(webSocketUrl(target.url, ticket));
  const timeoutMs = options.timeoutMs ?? 15_000;
  const waiting = new Map<string, PromiseWithResolvers<Reply>>();
  const opened = Promise.withResolvers<void>();
  let lost: PairingFailed | null = null;
  let sequence = 0;

  const failAll = (error: PairingFailed) => {
    lost = error;
    opened.reject(error);

    for (const reply of waiting.values()) reply.reject(error);

    waiting.clear();
  };

  const call = (command: Command): Promise<Reply> => {
    if (lost) return Promise.reject(lost);

    sequence += 1;
    const id = `pairing-${sequence}`;
    const reply = Promise.withResolvers<Reply>();
    const timer = setTimeout(
      () =>
        reply.reject(new PairingFailed("The environment didn't answer in time.", "unreachable")),
      timeoutMs,
    );

    waiting.set(id, reply);
    socket.send(JSON.stringify({ id, command }));

    return reply.promise.finally(() => {
      clearTimeout(timer);
      waiting.delete(id);
    });
  };

  const expect = async <Type extends Reply["type"]>(
    command: Command,
    type: Type,
  ): Promise<Extract<Reply, { type: Type }>> => {
    const reply = await call(command);

    if (reply.type === "error") {
      const code = failure(reply.code, "failed");

      throw new PairingFailed(code === "failed" ? reply.message : messages[code], code);
    }

    if (!isReplyOf(reply, type)) throw new PairingFailed(messages.failed, "failed");

    return reply;
  };

  socket.onopen = () => opened.resolve();
  socket.onerror = () => failAll(new PairingFailed(messages.unreachable, "unreachable"));
  socket.onclose = () => failAll(new PairingFailed(messages.unreachable, "unreachable"));
  socket.onmessage = (event) => {
    const decoded = Result.try(() => decodeResponse(JSON.parse(String(event.data))));

    if (Result.isFailure(decoded) || isPush(decoded.success)) return;

    waiting.get(decoded.success.id)?.resolve(decoded.success);
  };

  const close = () => {
    socket.onclose = null;
    socket.close();
  };

  const start = async (): Promise<PairingSession> => {
    await opened.promise;
    const hello = await expect({ type: "hello", protocolVersion, client: options.client }, "hello");

    if (!compatibleProtocol(hello.protocolVersion))
      throw new PairingFailed(messages.incompatible, "incompatible");

    const { preview } = await expect({ type: "pairing-preview" }, "pairing-preview");

    return {
      preview,
      close,
      pair: async (input) => {
        const paired = await expect(
          {
            type: "pair-device",
            deviceName: input.deviceName,
            scopes: input.scopes,
            platform: input.platform,
          },
          "device-paired",
        ).finally(close);

        return {
          route: { url: target.url, token: paired.token },
          device: paired.device,
          environmentId: paired.environmentId,
          machine: paired.machine,
        };
      },
    };
  };

  return start().catch((cause: unknown) => {
    close();

    throw cause;
  });
}

export async function previewPairing(
  target: PairingTarget,
  options: PairingOptions,
): Promise<PairingPreview> {
  const session = await openPairing(target, options);
  session.close();

  return session.preview;
}

export async function pairWithSecret(
  target: PairingTarget,
  options: PairingOptions & PairInput,
): Promise<PairedEnvironment> {
  const session = await openPairing(target, options);

  return session.pair(options);
}

function isReplyOf<Type extends Reply["type"]>(
  reply: Reply,
  type: Type,
): reply is Extract<Reply, { type: Type }> {
  return reply.type === type;
}
