import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import {
  allCommandScopes,
  CommandScope,
  type ClientKind,
  type Command,
  type CommandRequirement,
  commandScopes,
  type ErrorCode,
  type Push,
  pushScopes,
} from "@chef/protocol";
import { Option, Schema } from "effect";

export const minimumTokenLength = 32;

const ticketLifetimeMs = 30_000;
const failureWindowMs = 60_000;
const failuresPerWindow = 20;

export type ConnectionAccess = {
  readonly transport: "unix" | "tcp";
  readonly scopes: ReadonlyArray<CommandScope>;
  readonly deviceId: string | null;
  readonly ip: string | null;
  pairingId: string | null;
  client: { readonly kind: ClientKind; readonly version: string } | null;
};

export type RemoteIdentity =
  | { readonly kind: "token"; readonly scopes: ReadonlyArray<CommandScope> }
  | {
      readonly kind: "device";
      readonly deviceId: string;
      readonly scopes: ReadonlyArray<CommandScope>;
    }
  | { readonly kind: "pairing"; readonly pairingId: string };

export type Refusal = Extract<
  ErrorCode,
  | "pairing-unknown"
  | "pairing-expired"
  | "pairing-used"
  | "pairing-cancelled"
  | "pairing-locked"
  | "revoked"
  | "token-refused"
>;

export type Authentication = RemoteIdentity | { readonly kind: "refused"; readonly code: Refusal };

export type RemoteAuthority = {
  readonly authenticate: (bearer: string) => Promise<Authentication>;
  readonly stillValid: (identity: RemoteIdentity) => Promise<boolean>;
};

export type RemoteAuthConfig = {
  readonly staticToken: {
    readonly digest: Buffer;
    readonly scopes: ReadonlyArray<CommandScope>;
  } | null;
  readonly allowedOrigins: ReadonlySet<string>;
};

export class RemoteListenerConfigError extends Error {
  override readonly name = "RemoteListenerConfigError";
}

const decodeScope = Schema.decodeUnknownOption(CommandScope);

export function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function parseListenAddress(value: string): { host: string; port: number } {
  const separator = value.lastIndexOf(":");
  const host = separator > 0 ? value.slice(0, separator).replace(/^\[(.*)\]$/, "$1") : "127.0.0.1";
  const port = Number(separator >= 0 ? value.slice(separator + 1) : value);

  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new RemoteListenerConfigError("CHEF_DAEMON_TCP must look like host:port");

  return { host, port };
}

function parseScopes(value: string | undefined): ReadonlyArray<CommandScope> {
  if (value === undefined || value.trim() === "") return ["read", "operate"];

  return value.split(",").map((entry) => {
    const scope = decodeScope(entry.trim());

    if (Option.isNone(scope))
      throw new RemoteListenerConfigError(
        `CHEF_DAEMON_TOKEN_SCOPES accepts ${allCommandScopes.join(", ")}`,
      );

    return scope.value;
  });
}

export function bootListenAddress(
  environment: NodeJS.ProcessEnv,
): { host: string; port: number } | null {
  const address = environment.CHEF_DAEMON_TCP?.trim();

  return address ? parseListenAddress(address) : null;
}

export function remoteAuthConfig(environment: NodeJS.ProcessEnv): RemoteAuthConfig {
  const token = environment.CHEF_DAEMON_TOKEN ?? "";

  if (token !== "" && token.length < minimumTokenLength)
    throw new RemoteListenerConfigError(
      `CHEF_DAEMON_TOKEN needs at least ${minimumTokenLength} characters`,
    );

  const origins = (environment.CHEF_DAEMON_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");

  return {
    staticToken:
      token === ""
        ? null
        : { digest: digest(token), scopes: parseScopes(environment.CHEF_DAEMON_TOKEN_SCOPES) },
    allowedOrigins: new Set(origins),
  };
}

function bearerToken(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;

  return match?.[1] ?? null;
}

export function originAllowed(config: RemoteAuthConfig, request: IncomingMessage): boolean {
  const { origin, host } = request.headers;

  return (
    origin === undefined ||
    config.allowedOrigins.has(origin) ||
    (host !== undefined && (origin === `http://${host}` || origin === `https://${host}`))
  );
}

class FailureLimiter {
  private readonly failures = new Map<string, { count: number; since: number }>();

  blocked(address: string): boolean {
    const entry = this.failures.get(address);

    if (!entry) return false;

    if (Date.now() - entry.since > failureWindowMs) {
      this.failures.delete(address);

      return false;
    }

    return entry.count >= failuresPerWindow;
  }

  fail(address: string): void {
    const now = Date.now();

    for (const [key, entry] of this.failures)
      if (now - entry.since > failureWindowMs) this.failures.delete(key);

    const entry = this.failures.get(address);

    if (entry) entry.count += 1;
    else this.failures.set(address, { count: 1, since: now });
  }
}

export type UpgradeOutcome =
  | { readonly kind: "accepted"; readonly identity: RemoteIdentity }
  | {
      readonly kind: "refused";
      readonly status: 401 | 403 | 429;
      readonly code: Refusal | "forbidden" | "rate-limited";
    };

export class RemoteGate {
  private readonly tickets = new Map<string, { expiresAt: number; identity: RemoteIdentity }>();
  private readonly limiter = new FailureLimiter();

  constructor(
    readonly config: RemoteAuthConfig,
    private readonly authority: RemoteAuthority,
  ) {}

  async authorizeUpgrade(request: IncomingMessage): Promise<UpgradeOutcome> {
    if (!originAllowed(this.config, request))
      return { kind: "refused", status: 403, code: "forbidden" };

    const address = request.socket.remoteAddress ?? "";

    if (this.limiter.blocked(address))
      return { kind: "refused", status: 429, code: "rate-limited" };

    const bearer = bearerToken(request);
    const ticket = new URL(request.url ?? "/", "http://chef.invalid").searchParams.get("ticket");
    const identity: Authentication =
      bearer !== null
        ? await this.authenticate(bearer)
        : ((ticket !== null ? this.redeem(ticket) : null) ?? {
            kind: "refused",
            code: "token-refused",
          });

    if (identity.kind !== "refused" && (await this.authority.stillValid(identity)))
      return { kind: "accepted", identity };

    this.limiter.fail(address);

    return {
      kind: "refused",
      status: 401,
      code: identity.kind === "refused" ? identity.code : "token-refused",
    };
  }

  async handleHttp(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const origin = request.headers.origin;
    const corsOrigin = origin !== undefined && this.config.allowedOrigins.has(origin);

    if (!originAllowed(this.config, request)) {
      response.writeHead(403).end();

      return;
    }

    if (corsOrigin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Headers", "Authorization");
      response.setHeader("Access-Control-Allow-Methods", "POST");
      response.setHeader("Vary", "Origin");
    }

    const path = new URL(request.url ?? "/", "http://chef.invalid").pathname;

    if (path !== "/v1/ws-ticket") {
      response.writeHead(404).end();

      return;
    }

    if (request.method === "OPTIONS") {
      response.writeHead(204).end();

      return;
    }

    if (request.method !== "POST") {
      response.writeHead(405).end();

      return;
    }

    const address = request.socket.remoteAddress ?? "";

    if (this.limiter.blocked(address)) {
      response
        .writeHead(429, { "Content-Type": "application/json", "Cache-Control": "no-store" })
        .end(JSON.stringify({ error: "rate-limited" }));

      return;
    }

    const bearer = bearerToken(request);
    const identity: Authentication =
      bearer === null
        ? { kind: "refused", code: "token-refused" }
        : await this.authenticate(bearer);

    if (identity.kind === "refused") {
      this.limiter.fail(address);
      response
        .writeHead(401, { "Content-Type": "application/json", "Cache-Control": "no-store" })
        .end(JSON.stringify({ error: identity.code }));

      return;
    }

    response
      .writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
      .end(JSON.stringify({ ticket: this.issue(identity), expiresInMs: ticketLifetimeMs }));
  }

  forget(matches: (identity: RemoteIdentity) => boolean): void {
    for (const [ticket, entry] of this.tickets)
      if (matches(entry.identity)) this.tickets.delete(ticket);
  }

  private async authenticate(bearer: string): Promise<Authentication> {
    const token = this.config.staticToken;

    if (token && timingSafeEqual(digest(bearer), token.digest))
      return { kind: "token", scopes: token.scopes };

    return this.authority.authenticate(bearer);
  }

  private issue(identity: RemoteIdentity): string {
    const now = Date.now();

    for (const [ticket, entry] of this.tickets)
      if (entry.expiresAt <= now) this.tickets.delete(ticket);

    const ticket = randomBytes(32).toString("base64url");
    this.tickets.set(ticket, { expiresAt: now + ticketLifetimeMs, identity });

    return ticket;
  }

  private redeem(ticket: string): RemoteIdentity | null {
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);

    return entry !== undefined && entry.expiresAt > Date.now() ? entry.identity : null;
  }
}

export function connectionAccess(identity: RemoteIdentity, ip: string | null): ConnectionAccess {
  return {
    ip,
    transport: "tcp",
    scopes: identity.kind === "pairing" ? [] : identity.scopes,
    deviceId: identity.kind === "device" ? identity.deviceId : null,
    pairingId: identity.kind === "pairing" ? identity.pairingId : null,
    client: null,
  };
}

export function granted(access: ConnectionAccess, requirement: CommandRequirement): boolean {
  if (requirement === "pairing") return access.pairingId !== null;

  return access.scopes.includes("admin") || access.scopes.includes(requirement);
}

export function commandAllowed(access: ConnectionAccess, command: Command): boolean {
  return granted(access, commandScopes[command.type]);
}

export function pushAllowed(access: ConnectionAccess, push: Push): boolean {
  if (access.transport === "tcp" && access.client === null) return false;

  return granted(access, pushScopes[push.type]);
}
