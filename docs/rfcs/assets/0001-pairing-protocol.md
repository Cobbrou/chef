# Pairing and remote access protocol (RFC 0001, step 14)

Reference for the desktop and mobile UI. Schemas live in `packages/protocol/src/index.ts`; the client helpers in
`@chef/client-runtime/links`, `/pairing` and `/connection`. Field names below are exact.

## Transport and credentials

- The TCP listener speaks the same WebSocket protocol as the Unix socket. Every TCP connection must send `hello`
  first (`error.code = "hello-required"` otherwise).
- Credentials never travel in a URL. The client calls `POST /v1/ws-ticket` with `Authorization: Bearer <credential>`
  and opens `ws(s)://host/?ticket=<one-use 30 s ticket>`. Clients that can set headers on the upgrade may send the
  same `Authorization` header there instead.
- A credential is one of:
  - **device token** `cdt_<43 base64url chars>` (256-bit, stored as sha256 in `devices`), scopes of the device;
  - **pairing secret** `cps_<43 base64url chars>` (256-bit, one use, memory only, hashed), opens a _pairing
    connection_;
  - **short code** `XXXX-XXXX` (8 Crockford base32 chars). Accepted case-insensitively, with or without dash, with
    `I`/`L` → `1` and `O` → `0`. Opens a pairing connection to the same offer as its secret;
  - the env bootstrap token `CHEF_DAEMON_TOKEN` (scopes `CHEF_DAEMON_TOKEN_SCOPES`, default `read,operate`).
- `POST /v1/ws-ticket` answers `200 { ticket, expiresInMs }`, or `401 { error }` with `error` one of
  `token-refused`, `revoked`, `pairing-unknown`, `pairing-expired`, `pairing-used`, `pairing-cancelled`,
  `pairing-locked`; `403` for a foreign `Origin`; `429 { error: "rate-limited" }` after 20 failures per minute from
  one address. A refused WebSocket upgrade carries the same JSON body.
- A pairing connection has no scopes: it may only send `hello`, `pairing-preview` and `pair-device`.
- Wrong short codes: each unknown code counts against every pending offer; after 5 an offer is locked
  (`pairing-changed` `locked`, then `pairing-locked`).
- Live connections of a revoked device, or bound to a cancelled/expired/locked offer, are closed with WebSocket code
  `4401` (reason `revoked` for devices).

## Link

`chef://pair?env=<encodeURIComponent(url)>#<secret>`. The secret stays in the fragment. `parsePairLink(link)` returns
`{ kind: "secret", url, secret }` for `cps_` fragments and `{ kind: "token", url, token }` for the legacy static-token
form; `parsePairingLink` keeps returning only the token form. `pairingTarget(url, secretOrCode)` builds a target from a
typed short code (normalised) or a secret, or `null`.

## Commands

Scope `admin` means the Unix socket (desktop) or an admin device. `pairing` means a pairing connection.

| Command                   | Scope   | Request fields                                                          | Reply                                                      |
| ------------------------- | ------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| `remote-access`           | admin   | –                                                                       | `remote-access { listener, offers, devices }`              |
| `remote-listener`         | admin   | –                                                                       | `remote-listener { listener }`                             |
| `enable-remote-listener`  | admin   | `host: string`, `port: 0..65535` (0 = any), `publicUrl?: https \| null` | `remote-listener { listener }`                             |
| `disable-remote-listener` | admin   | –                                                                       | `remote-listener { listener }`                             |
| `start-pairing`           | admin   | `scopes?`, `deviceName?: string \| null`, `ttlSeconds?`, `url?`         | `pairing-started { offer, secret, shortCode, link }`       |
| `cancel-pairing`          | admin   | `pairingId: uuid`                                                       | `pairing-offers { offers }`                                |
| `pairing-preview`         | pairing | –                                                                       | `pairing-preview { preview }` (does not consume the offer) |
| `pair-device`             | pairing | `deviceName: string`, `scopes?`, `platform?: DevicePlatform`            | `device-paired { device, token, environmentId, machine }`  |
| `list-devices`            | admin   | –                                                                       | `devices { devices }`                                      |
| `rename-device`           | admin   | `deviceId: uuid`, `name: string (1–64)`                                 | `devices { devices }`                                      |
| `revoke-device`           | admin   | `deviceId: uuid`                                                        | `devices { devices }`, closes the device's connections     |

Rules:

- `start-pairing.scopes`: `read` is always added; empty or missing means `["read", "operate"]`. A caller can only
  delegate scopes it holds (`scope-not-delegable`). `ttlSeconds` defaults to 300 and must be 30–3600
  (`invalid-ttl`). `url` overrides the advertised address. The advertised URL must not send a token in clear:
  `http` is only allowed on loopback, `100.64.0.0/10`, `*.ts.net`, `*.netbird.cloud` or a domain in
  `CHEF_DAEMON_OVERLAY_DOMAINS` (`unsafe-address`). No listener → `listener-disabled`.
- `pair-device.scopes` may narrow the offer, never widen it (`scope-not-delegable`). `read` is kept. The admin's
  `deviceName` on the offer wins over the phone's.
- `enable-remote-listener.host` must be loopback or in `100.64.0.0/10` (`address-not-allowed`, also when the address
  isn't on this machine right now). `publicUrl` must be https (`invalid-url`). A taken port → `port-in-use` with
  `details`, and the listener stays off. Settings persist in SQLite and are restored at boot.
- `CHEF_DAEMON_TCP` has priority: when set, the listener `source` is `env` and `enable-`/`disable-remote-listener`
  are refused with `env-override` (nothing is saved).
- Enabling or disabling cancels pending offers. Disabling closes TCP connections but revokes nothing: devices stay
  paired, go offline, and reconnect when the listener is back.
- Pending offers, secrets and short codes live only in daemon memory; a restart cancels them.

## Shapes

```ts
type CommandScope = "read" | "operate" | "git" | "terminal" | "admin";

type DevicePlatform = {
  os: "ios" | "android" | "macos" | "windows" | "linux" | "web" | "other";
  osVersion?: string; // ≤ 64
  model?: string; // ≤ 128
};

type Device = {
  id: string;
  name: string;
  scopes: CommandScope[];
  clientKind: "desktop" | "mobile" | "cli" | null; // from the pairing hello
  platform: DevicePlatform | null;
  createdAt: string; // ISO
  lastSeenAt: string | null; // updated on connect, throttled to 1 min
  lastSeenIp: string | null; // remote address of the last connection
  online: boolean; // has a live connection
};

type PairingNetwork =
  "overlay-tailscale" | "overlay-netbird" | "overlay" | "loopback-proxy" | "localhost" | "other";

type PairingOffer = {
  id: string;
  deviceName: string | null;
  scopes: CommandScope[];
  url: string; // advertised environment origin
  network: PairingNetwork;
  createdAt: string;
  expiresAt: string;
}; // never contains the secret or the short code

type PairingPreview = {
  environmentId: string;
  machine: { id: string; name: string; platform: string };
  url: string;
  network: PairingNetwork;
  scopes: CommandScope[];
  deviceName: string | null;
  expiresAt: string;
};

type ListenerCandidate = {
  host: string;
  kind: "loopback" | "overlay";
  network: "tailscale" | "netbird" | null;
  interfaceName: string | null;
  label: string;
}; // overlay IPv4 in 100.64.0.0/10, then 127.0.0.1; plain LAN is never offered

type RemoteListener = {
  state: "off" | "listening" | "unreachable";
  unreachableSince: string | null; // overlay address vanished or bind failed; retried every 5 s
  host: string | null;
  port: number | null;
  publicUrl: string | null;
  url: string | null; // what pairing links advertise; null unless listening
  source: "env" | "settings" | null;
  saved: { host: string; port: number; publicUrl: string | null; enabled: boolean } | null;
  staticToken: boolean; // CHEF_DAEMON_TOKEN is set
  candidates: ListenerCandidate[];
};
```

## Push events (scope admin)

| Event                     | Payload                        | When                                                                                    |
| ------------------------- | ------------------------------ | --------------------------------------------------------------------------------------- |
| `pairing-changed`         | `{ change: PairingChange }`    | offer `created`, `consumed` (with `device`), `expired`, `cancelled`, `locked`           |
| `devices-changed`         | `{ devices: Device[] }`        | paired, renamed, revoked, a device connects or disconnects (online/offline, lastSeen\*) |
| `remote-listener-changed` | `{ listener: RemoteListener }` | enabled, disabled, became unreachable, recovered                                        |

`PairingChange = { status: "created" | "expired" | "cancelled" | "locked", offer } | { status: "consumed", offer, device }`.

"Waiting for scan" = `pairing-started` reply / `created`; "device connected" = `consumed`, then `devices-changed`
with `online: true` once the phone connects with its token.

## Errors

`{ id, type: "error", message, code?, details? }`. Pairing and listener codes: `hello-required`, `forbidden`,
`rate-limited`, `scope-not-delegable`, `invalid-ttl`, `pairing-unknown`, `pairing-expired`, `pairing-used`,
`pairing-cancelled`, `pairing-locked`, `revoked`, `token-refused`, `device-unknown`, `listener-disabled`,
`address-not-allowed`, `unsafe-address`, `port-in-use`, `env-override`, `invalid-url`.

`details` for `port-in-use`: `{ kind: "port-in-use", host, port, pid: number | null, processName: string | null }`
(best effort through `ss` or `lsof`).

## Hello capabilities

`pairing: true`, `listener-control: true`; `tcp-listener` and `ws-ticket` are true while the listener is bound.

## Client runtime

```ts
// @chef/client-runtime/pairing
openPairing(target: { url; secret /* or short code */ }, { client, overlayDomains?, createWebSocket?, timeoutMs? })
  → Promise<{ preview: PairingPreview; pair(input: { deviceName; scopes?; platform? }): Promise<PairedEnvironment>; close() }>
previewPairing(target, options) → Promise<PairingPreview>
pairWithSecret(target, options & { deviceName; scopes?; platform? }) → Promise<PairedEnvironment>
pairingTarget(url, secretOrCode) → PairingTarget | null
type PairedEnvironment = { route: { url; token }; device: Device; environmentId: string; machine };
class PairingFailed { code: "pairing-unknown" | "pairing-expired" | "pairing-used" | "pairing-cancelled"
  | "pairing-locked" | "scope-not-delegable" | "rate-limited" | "invalid-code" | "insecure-route"
  | "unreachable" | "unauthorized" | "incompatible" | "failed" }

// @chef/client-runtime/connection
type TransportState = "idle" | "connecting" | "connected" | "offline" | "incompatible"
  | "unauthorized" /* token-refused */ | "revoked";
RequestFailed { message; field?; code?: ErrorCode }
```

`openPairing` refuses plain http outside loopback/overlays (`insecure-route`) before any request, like
`routeSendsTokenInClear`. Store `route.token` in secure storage; it is never shown again.
