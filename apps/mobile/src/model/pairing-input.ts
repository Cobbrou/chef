import {
  isPrivateOverlayHost,
  normalizeEnvironmentUrl,
  parsePairingLink,
} from "@chef/client-runtime/links";
import type { CommandScope } from "@chef/protocol";

export type PairingCredential =
  | { readonly kind: "token"; readonly token: string }
  | { readonly kind: "secret"; readonly secret: string }
  | { readonly kind: "code"; readonly code: string };

export type PairingTarget = { readonly url: string; readonly credential: PairingCredential };

export type PairingNetwork =
  | "overlay-tailscale"
  | "overlay-netbird"
  | "overlay"
  | "loopback-proxy"
  | "localhost"
  | "other";

export const pairingSecretPrefix = "cps_";
const shortCodeAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const shortCodeAliases: Readonly<Record<string, string>> = { I: "1", L: "1", O: "0" };
const minimumTokenLength = 32;

export function normalizeShortCode(value: string): string | null {
  const compact = value
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/[ILO]/g, (letter) => shortCodeAliases[letter] ?? letter);

  if (compact.length !== 8 || [...compact].some((char) => !shortCodeAlphabet.includes(char)))
    return null;

  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function readCredential(value: string): PairingCredential | null {
  const trimmed = value.trim();

  if (trimmed.startsWith(pairingSecretPrefix)) return { kind: "secret", secret: trimmed };

  const code = normalizeShortCode(trimmed);

  if (code) return { kind: "code", code };

  return trimmed.length >= minimumTokenLength && !/\s/.test(trimmed)
    ? { kind: "token", token: trimmed }
    : null;
}

export function credentialText(credential: PairingCredential): string {
  if (credential.kind === "token") return credential.token;
  if (credential.kind === "secret") return credential.secret;

  return credential.code;
}

export type ScannedCode =
  | { readonly kind: "target"; readonly target: PairingTarget }
  | { readonly kind: "foreign"; readonly data: string };

export function readPairingLink(value: string): PairingTarget | null {
  const route = parsePairingLink(value);
  const credential = route ? readCredential(route.token) : null;

  return route && credential ? { url: route.url, credential } : null;
}

export function readScannedCode(data: string): ScannedCode {
  const target = readPairingLink(data);

  return target ? { kind: "target", target } : { kind: "foreign", data: data.trim() };
}

export function readAddress(value: string): string | null {
  return normalizeEnvironmentUrl(value);
}

export function hostAndPort(url: string): { readonly host: string; readonly port: string } {
  const parsed = new URL(url);

  return {
    host: parsed.hostname,
    port: parsed.port || (parsed.protocol === "https:" ? "443" : "80"),
  };
}

export function displayAddress(url: string): string {
  const parsed = new URL(url);

  return parsed.protocol === "http:" ? parsed.host : `${parsed.protocol}//${parsed.host}`;
}

function matches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function networkOf(url: string, overlayDomains: readonly string[]): PairingNetwork {
  const { hostname, protocol } = new URL(url);
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (host === "localhost" || host === "::1" || host.startsWith("127."))
    return protocol === "https:" ? "loopback-proxy" : "localhost";

  if (matches(host, "netbird.cloud")) return "overlay-netbird";
  if (matches(host, "ts.net")) return "overlay-tailscale";
  if (isPrivateOverlayHost(host, overlayDomains)) return "overlay";

  return "other";
}

const networkLabels: Record<PairingNetwork, string> = {
  "overlay-netbird": "NetBird",
  "overlay-tailscale": "Tailscale",
  overlay: "NetBird or Tailscale",
  "loopback-proxy": "HTTPS proxy",
  localhost: "This computer",
  other: "HTTPS",
};

export function networkLabel(network: PairingNetwork): string {
  return networkLabels[network];
}

export function overlayName(network: PairingNetwork): string {
  if (network === "overlay-netbird") return "NetBird";
  if (network === "overlay-tailscale") return "Tailscale";

  return "NetBird or Tailscale";
}

const platformLabels: Readonly<Record<string, string>> = {
  darwin: "macOS",
  macos: "macOS",
  linux: "Linux",
  win32: "Windows",
  windows: "Windows",
};

export function platformLabel(platform: string): string {
  return platformLabels[platform.toLowerCase()] ?? platform;
}

export function computerName(machine: {
  readonly name: string;
  readonly platform: string;
}): string {
  return platformLabel(machine.platform) === "macOS" ? "the Mac" : machine.name;
}

export const sensitiveScopes: ReadonlyArray<CommandScope> = ["git", "terminal", "admin"];

export function isSensitive(scope: CommandScope): boolean {
  return sensitiveScopes.includes(scope);
}
