export type EnvironmentRoute = {
  readonly url: string;
  readonly token: string;
};

export function normalizeEnvironmentUrl(value: string): string | null {
  const trimmed = value.trim();

  if (trimmed === "") return null;

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;

  try {
    const url = new URL(candidate);

    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.hostname === "") return null;

    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function parsePairingLink(link: string): EnvironmentRoute | null {
  const trimmed = link.trim();
  const match = /^chef:\/\/pair\?([^#]*)#(.+)$/.exec(trimmed);

  if (!match) return null;

  const environment = new URLSearchParams(match[1]).get("env");
  const url = environment ? normalizeEnvironmentUrl(environment) : null;
  const token = decodeURIComponent(match[2] ?? "");

  return url && token !== "" ? { url, token } : null;
}

export function pairingLink(route: EnvironmentRoute): string {
  return `chef://pair?env=${encodeURIComponent(route.url)}#${encodeURIComponent(route.token)}`;
}

export function threadLink(environmentId: string, threadId: string): string {
  return `chef://env/${encodeURIComponent(environmentId)}/thread/${encodeURIComponent(threadId)}`;
}

export function webSocketUrl(environmentUrl: string, ticket: string): string {
  const url = new URL(environmentUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/";
  url.search = new URLSearchParams({ ticket }).toString();

  return url.toString();
}

export function routeSendsTokenInClear(route: EnvironmentRoute): boolean {
  const url = new URL(route.url);
  const host = url.hostname;
  const privateHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".ts.net") ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host);

  return url.protocol === "http:" && !privateHost;
}
