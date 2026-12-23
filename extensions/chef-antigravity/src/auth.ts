import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import type { ProviderConfig } from "@earendil-works/pi-coding-agent";
import { z } from "zod";

import {
  AntigravityError,
  callAntigravity,
  clientId,
  clientSecret,
  signInAgain,
  userAgent,
} from "./client";

type OAuth = NonNullable<ProviderConfig["oauth"]>;

type Credentials = Awaited<ReturnType<OAuth["login"]>>;

type Callbacks = Parameters<OAuth["login"]>[0];

const callbackPort = 51_121;
const callbackPath = "/oauth-callback";
const redirectUri = `http://localhost:${callbackPort}${callbackPath}`;
const requestTimeoutMs = 30_000;
const setupAttempts = 10;
const setupDelayMs = 5000;

const scopes = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/cclog",
  "https://www.googleapis.com/auth/experimentsandconfigs",
];

const Tokens = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
});

const Project = z
  .union([z.string(), z.object({ id: z.string() }).transform(({ id }) => id)])
  .optional()
  .transform((id) => id || undefined);

const Account = z.object({
  cloudaicompanionProject: Project,
  allowedTiers: z
    .array(z.object({ id: z.string().optional(), isDefault: z.boolean().optional() }))
    .default([]),
});

const Setup = z.object({
  done: z.boolean().default(false),
  response: z.object({ cloudaicompanionProject: Project }).optional(),
});

const RequestKey = z.object({ token: z.string().min(1), project: z.string().min(1) });

const metadata = JSON.stringify({ metadata: { ideType: "ANTIGRAVITY" } });

async function exchange(
  grant: Record<string, string>,
  signal: AbortSignal,
): Promise<z.infer<typeof Tokens>> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": userAgent },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]),
  });

  if (response.ok) return Tokens.parse(await response.json());

  const refused = (await response.text()).includes("invalid_grant");

  throw new AntigravityError(
    refused ? signInAgain : `Google's sign-in service answered ${response.status}. Try again.`,
  );
}

async function ask<T>(
  method: string,
  token: string,
  body: string,
  answer: z.ZodType<T>,
  signal: AbortSignal,
): Promise<T> {
  const response = await callAntigravity(
    method,
    token,
    body,
    AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]),
  );

  if (!response.ok)
    throw new AntigravityError(
      `Antigravity refused this account (${response.status}). Open Antigravity with it once, then try again.`,
    );

  return answer.parse(await response.json());
}

async function accountProject(token: string, signal: AbortSignal): Promise<string> {
  const account = await ask("loadCodeAssist", token, metadata, Account, signal);

  if (account.cloudaicompanionProject) return account.cloudaicompanionProject;

  const tier = account.allowedTiers.find(({ isDefault }) => isDefault) ?? account.allowedTiers[0];
  const tierId = tier?.id ?? "free-tier";

  for (let attempt = 0; attempt < setupAttempts; attempt += 1) {
    if (attempt > 0) await sleep(setupDelayMs, undefined, { signal });

    const { done, response } = await ask(
      "onboardUser",
      token,
      JSON.stringify({ tierId }),
      Setup,
      signal,
    );

    if (done && response?.cloudaicompanionProject) return response.cloudaicompanionProject;
    if (done) break;
  }

  throw new AntigravityError(
    "Google hasn't set this account up for Antigravity. Open Antigravity with it once, then try again.",
  );
}

function codeFrom(address: string, state: string): string {
  const url = URL.canParse(address.trim()) ? new URL(address.trim()) : undefined;
  const code = url?.searchParams.get("code");

  if (!code || url?.searchParams.get("state") !== state)
    throw new AntigravityError("That address isn't from this sign-in. Start again.");

  return code;
}

interface Callback {
  readonly address: Promise<string>;
  readonly close: () => void;
}

function listenForCallback(): Callback {
  const { promise, resolve } = Promise.withResolvers<string>();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", redirectUri);

    if (url.pathname !== callbackPath) {
      response.writeHead(404).end();

      return;
    }

    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.end("You can close this page and go back to Chef.");
    resolve(url.href);
  });

  server.on("error", () => undefined);
  server.listen(callbackPort, "localhost");

  return {
    address: promise,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

function abandoned(signal: AbortSignal): Promise<never> {
  const { promise, reject } = Promise.withResolvers<never>();
  const stop = () => reject(new AntigravityError("Sign-in was cancelled."));

  if (signal.aborted) stop();
  else signal.addEventListener("abort", stop, { once: true });

  return promise;
}

export async function login(callbacks: Callbacks): Promise<Credentials> {
  const signal = callbacks.signal ?? new AbortController().signal;
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");

  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    access_type: "offline",
    prompt: "consent",
  }).toString();

  const callback = listenForCallback();

  try {
    callbacks.onAuth({
      url: url.href,
      instructions:
        "Google doesn't allow this sign-in outside its own apps and may suspend your Antigravity access. If the last page doesn't load, copy its full address and paste it here.",
    });

    const address = await Promise.race([
      callback.address,
      callbacks.onPrompt({ message: "Paste the address of the last page" }),
      abandoned(signal),
    ]);

    const tokens = await exchange(
      {
        grant_type: "authorization_code",
        code: codeFrom(address, state),
        redirect_uri: redirectUri,
        code_verifier: verifier,
      },
      signal,
    );

    if (!tokens.refresh_token)
      throw new AntigravityError("Google didn't return a lasting sign-in. Try again.");

    return {
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      expires: Date.now() + tokens.expires_in * 1000,
      project: await accountProject(tokens.access_token, signal),
    };
  } finally {
    callback.close();
  }
}

export async function refresh(credentials: Credentials, signal: AbortSignal): Promise<Credentials> {
  const tokens = await exchange(
    { grant_type: "refresh_token", refresh_token: credentials.refresh },
    signal,
  );

  return {
    ...credentials,
    access: tokens.access_token,
    refresh: tokens.refresh_token ?? credentials.refresh,
    expires: Date.now() + tokens.expires_in * 1000,
  };
}

export const requestKey = ({ access, project }: Credentials): string =>
  JSON.stringify({ token: access, project });

export function readRequestKey(key: string | undefined): z.infer<typeof RequestKey> {
  try {
    return RequestKey.parse(JSON.parse(key ?? ""));
  } catch {
    throw new AntigravityError(signInAgain);
  }
}
