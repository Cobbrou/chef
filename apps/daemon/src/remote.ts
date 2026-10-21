import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { hostname } from "node:os";

import {
  allCommandScopes,
  CommandScope,
  type Capabilities,
  type ClientKind,
  type Command,
  commandScopes,
} from "@chef/protocol";
import { Option, Schema } from "effect";

export const daemonVersion = "0.0.0";

export const minimumTokenLength = 32;

const ticketLifetimeMs = 30_000;

export type ConnectionAccess = {
  readonly transport: "unix" | "tcp";
  readonly scopes: ReadonlyArray<CommandScope>;
  client: { readonly kind: ClientKind; readonly version: string } | null;
};

export type RemoteListenerConfig = {
  readonly host: string;
  readonly port: number;
  readonly tokenDigest: Buffer;
  readonly scopes: ReadonlyArray<CommandScope>;
  readonly allowedOrigins: ReadonlySet<string>;
};

export class RemoteListenerConfigError extends Error {
  override readonly name = "RemoteListenerConfigError";
}

const decodeScope = Schema.decodeUnknownOption(CommandScope);

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function parseAddress(value: string): { host: string; port: number } {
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

export function remoteListenerConfig(environment: NodeJS.ProcessEnv): RemoteListenerConfig | null {
  const address = environment.CHEF_DAEMON_TCP?.trim();

  if (!address) return null;

  const token = environment.CHEF_DAEMON_TOKEN ?? "";

  if (token.length < minimumTokenLength)
    throw new RemoteListenerConfigError(
      `CHEF_DAEMON_TCP needs CHEF_DAEMON_TOKEN with at least ${minimumTokenLength} characters`,
    );

  const origins = (environment.CHEF_DAEMON_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");

  return {
    ...parseAddress(address),
    tokenDigest: digest(token),
    scopes: parseScopes(environment.CHEF_DAEMON_TOKEN_SCOPES),
    allowedOrigins: new Set(origins),
  };
}

function bearerToken(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;

  return match?.[1] ?? null;
}

export function tokenMatches(config: RemoteListenerConfig, token: string | null): boolean {
  return token !== null && timingSafeEqual(digest(token), config.tokenDigest);
}

export function originAllowed(config: RemoteListenerConfig, request: IncomingMessage): boolean {
  const { origin, host } = request.headers;

  return (
    origin === undefined ||
    config.allowedOrigins.has(origin) ||
    (host !== undefined && (origin === `http://${host}` || origin === `https://${host}`))
  );
}

export class RemoteGate {
  private readonly tickets = new Map<string, number>();

  constructor(readonly config: RemoteListenerConfig) {}

  authorizeUpgrade(request: IncomingMessage): boolean {
    if (!originAllowed(this.config, request)) return false;
    if (tokenMatches(this.config, bearerToken(request))) return true;

    const ticket = new URL(request.url ?? "/", "http://chef.invalid").searchParams.get("ticket");

    return ticket !== null && this.redeem(ticket);
  }

  handleHttp(request: IncomingMessage, response: ServerResponse): void {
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

    if (!tokenMatches(this.config, bearerToken(request))) {
      response.writeHead(401).end();

      return;
    }

    response
      .writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
      .end(JSON.stringify({ ticket: this.issue(), expiresInMs: ticketLifetimeMs }));
  }

  private issue(): string {
    const now = Date.now();

    for (const [ticket, expiresAt] of this.tickets)
      if (expiresAt <= now) this.tickets.delete(ticket);

    const ticket = randomBytes(32).toString("base64url");
    this.tickets.set(ticket, now + ticketLifetimeMs);

    return ticket;
  }

  private redeem(ticket: string): boolean {
    const expiresAt = this.tickets.get(ticket);
    this.tickets.delete(ticket);

    return expiresAt !== undefined && expiresAt > Date.now();
  }
}

export function commandAllowed(access: ConnectionAccess, command: Command): boolean {
  return access.scopes.includes("admin") || access.scopes.includes(commandScopes[command.type]);
}

export function capabilities(remote: RemoteListenerConfig | null): Capabilities {
  return {
    hello: true,
    "command-scopes": true,
    "tcp-listener": remote !== null,
    "ws-ticket": remote !== null,
    subscriptions: false,
    "activity-feed": false,
    pairing: false,
  };
}

export function environmentMachine(machineId: string) {
  return { id: machineId, name: hostname(), platform: process.platform };
}
