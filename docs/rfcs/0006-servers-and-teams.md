# RFC 0006: servers and teams

- Status: accepted for servers and the desktop client; teaming is settled except for the [open questions](#10-open-questions)
- Supersedes: [RFC 0001, remote environments](./0001-remote-environments.md) and its [benchmark annex](./0001-remote-environments-benchmark.md)
- Issues: [#302](https://github.com/suiramdev/chef/issues/302) (the whole design), [#346](https://github.com/suiramdev/chef/issues/346), [#401](https://github.com/suiramdev/chef/issues/401), [#403](https://github.com/suiramdev/chef/issues/403), [#404](https://github.com/suiramdev/chef/issues/404), [#402](https://github.com/suiramdev/chef/issues/402), [#303](https://github.com/suiramdev/chef/issues/303)
- Model: Dray's [servers plan](https://github.com/monorepo-labs/dray/blob/main/apps/desktop/SERVERS-PLAN.md) and [remote access](https://github.com/monorepo-labs/dray/blob/main/apps/docs/content/reference/remote-access.mdx)

This RFC records decisions made in those issues. Anything they leave open is listed as an open question, not answered here.

| Part                                            | State when this was written                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| Standalone daemon (#346)                        | Built. Where it is published is open.                                             |
| No accounts in the daemon (#401)                | Built, [PR #408](https://github.com/suiramdev/chef/pull/408)                      |
| Desktop app connected to several servers (#403) | Built, [PR #414](https://github.com/suiramdev/chef/pull/414)                      |
| Server picker in the composer (#404)            | Designed, not merged. [Section 7](#7-composer) describes the issue, not the code. |
| Teams (#402)                                    | Main decisions made, one design question open. Nothing is built.                  |
| Sharing a mission (#303)                        | Partly settled. Nothing is built.                                                 |

## 1. Summary

A user runs the Chef daemon on machines they choose and uses all of them from one Chef client. The client is one screen connected to every server at once. A mission starts on a server the user picks and stays there.

Separately, users can share missions with other people through a team. A team is hosted apart from servers, by the users themselves.

## 2. Servers and teams

|                | **Server**                                                                                                               | **Team**                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| What it is     | A machine running the Chef daemon (`chef-daemon`). Missions, threads, terminals, projects and agents run and live on it. | The people who share access to missions, with their roles and invites. |
| Who uses it    | Its owner, through devices paired with it. **This computer** is the desktop's own server.                                | Its members, after they join it from a client.                         |
| What it knows  | Devices: paired, with scopes, revocable. Never people.                                                                   | People. Never missions' data or devices.                               |
| Who hosts it   | The user, on any supported machine.                                                                                      | The user, on a **team host** (`chef-team`), separate from servers.     |
| Where it shows | Settings → Servers, the composer's server picker, the server name on missions.                                           | Settings → Team, the share button of a mission.                        |

A user may host a server, a team, or both, and the two may run on the same machine.

Words follow the table:

- "Server" never means a group of people. "Team" and "member" never mean a machine.
- "Instance" is not used.
- RFC 0001's "environment" is now a server. The protocol keeps the older word in some names, such as `environmentId` in `hello` and `EnvironmentConnection` in `packages/client-runtime`.

Accounts once lived in the daemon (#347). They were removed because they made a server hold people.

## 3. Running a server

The [daemon README](../../apps/daemon/README.md) has the commands and configuration. The decisions are:

- **Hosts**: Linux x64, Linux arm64 and macOS arm64.
- **Distribution**: a tarball per platform, with Node.js bundled and native modules prebuilt, plus an install script. There is also a Docker image. The host needs neither the desktop app nor its own Node.js.
- **Supervision**: `chef-daemon install-service` installs a systemd user unit with linger on Linux, or a launchd agent on macOS. Docker relies on its restart policy.
- **Updates**: run the install script again, or pull a new image. There is no self-update command.
- **Version skew**: a client refuses a server with another protocol major version. It detects features by capability, never by version number, and warns when a server is older than itself. Today `protocolVersion` is a single integer, so any difference counts as another major version.

The desktop app still starts its own daemon and works with that one alone.

## 4. Network

```text
  desktop app                                         server
┌───────────────┐   wss://   ┌─────────────────┐  ws://127.0.0.1  ┌─────────────┐
│ Electron main ├───────────►│ overlay network ├─────────────────►│ chef-daemon │
│               │            │ or reverse proxy│                  └─────────────┘
│               │            └─────────────────┘
│               │   <dataDir>/daemon.sock     ┌───────────────────────────────┐
│               ├────────────────────────────►│ This computer's daemon        │
└───────────────┘                             └───────────────────────────────┘
```

- Clients reach a server through an overlay network (Tailscale, NetBird) or a reverse proxy (Caddy, nginx) that terminates TLS.
- The daemon listens on loopback and never terminates TLS itself. The TCP listener is off until its owner turns it on.
- Exposing the daemon's port directly to the internet is not supported.
- There is no Chef-hosted relay.

Two setups in the code bind something other than loopback. The daemon can listen on the machine's own overlay address, where the overlay encrypts the traffic. In Docker it listens on `0.0.0.0` inside the container, and the README publishes that port on the host's loopback only.

Clients use `wss://`. They use plain `ws://` only for loopback and overlay addresses.

## 5. Access to a server

A server has **one owner**. It has no users, invites, roles, passwords or sign-in. Access is a **device** paired with it.

- **Pairing**: a short code or a secret link, from the desktop's Devices settings or from `chef-daemon pair`. An offer works once and expires after five minutes by default. `chef-daemon pair` needs the local socket, so only someone logged in to the server can run it.
- **Tokens**: each device gets its own token. The server stores only a hash of it.
- **Scopes**: every command declares what it needs, one of `read`, `operate`, `git`, `terminal` or `admin`. A device holds the scopes it was granted, and pairing can narrow an offer's scopes but never widen them. `chef-daemon pair` offers every scope, since it adds the owner's own client.
- **Revocation**: the owner can revoke a device at any time, which closes its connections.
- **Local socket**: the Unix socket needs no token and holds `admin`. The permissions on the socket file protect it.
- **Visibility**: every paired device sees every mission on the server. Missions record no creator.
- **Authors**: a message sent from a paired device has a `person` author with `personId: null`, which means the server's owner.

The daemon also accepts one static token from its configuration, `CHEF_DAEMON_TOKEN`, for scripts.

The [pairing protocol reference](./assets/0001-pairing-protocol.md) still applies. It gives the exact commands, errors and limits.

## 6. Desktop client

The desktop app is one screen, connected to every added server at once. It has no switcher, no sign-in screen for servers and no full-window offline screen.

### Connections

- Electron main keeps the list of servers: an id minted when the server is added, a name, an address and a device token. It holds one connection per server through `packages/client-runtime`.
- Tokens are encrypted with `safeStorage` and never reach the renderer, which names a server only by its id. When the system has no usable keychain, the app refuses to add a server rather than store its token in plain text.
- **This computer** is the daemon the desktop app starts, reached over the Unix socket. It is always first, cannot be removed, and works as it did before.
- Every daemon id the renderer keeps is qualified by its server, so two servers never collide. In the code a remote id becomes `<server>~<uuid>`, and This computer's ids stay bare. A request goes to the server its ids name, and a request naming two servers is refused.

### Settings → Servers

- The page lists This computer first, then each added server with its status: connected, connecting, offline, incompatible (with both versions) or off. The code adds "refused", for a server that no longer accepts this device's token.
- **Add server** takes an address and a pairing code, or a link. It saves the server only once pairing works.
- A server can be turned off, renamed or removed. Removing it forgets the server and its token on this computer. Nothing on the server stops, and the device stays paired until the owner revokes it there.
- Settings for data a server owns act on This computer only at first: projects, agents and their chats, skills, MCP servers, model providers and devices. A server picker on those pages comes later.

### Missions

- One sidebar lists missions from every connected server. A mission on a remote server shows the server's name; one on This computer shows none.
- When a server goes offline, its missions stay in the sidebar, dimmed, and keep running there. An open one says `<server> is offline`, with **Try again**. Missions on other servers are not affected.
- The missions of an incompatible server cannot be opened.

The app keeps a remote server's missions in memory only. If it starts while a server is offline, that server's missions appear once it connects.

## 7. Composer

This section describes [#404](https://github.com/suiramdev/chef/issues/404), which was not merged when this was written.

- The user picks **the server first, then a project on that server**, then writes the mission.
- Projects belong to a server. The same repository cloned on two servers is two projects.
- The server picker lists This computer and the other servers with their status. Offline and incompatible servers are listed but cannot be picked. With only This computer, the picker is hidden.
- The project picker lists only the picked server's projects. Changing the server clears a project that isn't on it and picks that server's last-used project.
- The composer opens on the last server and project used, or on This computer if that server is no longer connected.
- On a remote server, adding a project clones it there. No path from the client machine is offered.
- Model, effort and agent pickers show what the picked server offers.
- **A mission never moves between servers.** It runs on the picked server for its whole life. Its header shows that server's name when it isn't This computer.

## 8. Teams

Teaming lets people share missions with each other. It is optional: a client with no team uses its servers as before. None of it is built.

### Settled

- **Users host the team themselves.** The team host is its own program, `chef-team`, with its own tarball and Docker image. It is not a mode of `chef-daemon`, though both can run on the same machine.
- **The team host holds people**: members, their roles (`admin` or `member`) and invites.
- **Joining**: the first person joins with the team host's one-time setup code and becomes its admin. After that, joining needs an invite.
- **One team per client, for now.** Settings → Team and the share button assume a single team. Joining several can come later.
- **A server's owner links the server to a team**, one team at a time. Members can then reach the missions shared with them, and nothing else on that server.
- **The team host signs, the server checks.** Linking stores the team's public key on the server. The team host issues member tokens that live 15 minutes, signed with its private key, and the server checks them offline. The server therefore keeps accepting members while the team host is down.
- **Removing a member takes effect when their current token expires**, so within 15 minutes. There is no faster path for now.
- **Sign-in**: the team host first offers email and password, and GitHub. OIDC, Google and Apple come later.
- **Credentials**: in a shared mission, a member's prompts and actions use the member's own model provider, agent and forge credentials, not the server owner's. How those credentials reach a server the member doesn't own is still to be designed.
- **Terminals**: members other than the server's owner have no access to terminals in a shared mission.
- **Owner agent**: any member of a shared mission may change its owner agent. Members post in the conversation like collaborating agents, and posting doesn't make anyone the owner.
- **Members reach a server directly**, at its own address, over an overlay network or a reverse proxy, as its owner does. The team host hands out access and never relays traffic.
- **Settings → Team** shows the client's team, its members and its invites. Admins invite people, change roles and remove members; members see the list read-only. It never lists devices, and Settings → Servers never lists people.

```text
              join, get a member token
   member ◄──────────────────────────────► team host (chef-team)
     │                                          │
     │ member token,                            │ public key,
     │ directly to the server                   │ stored when the owner links
     ▼                                          ▼
   server (chef-daemon): checks the token offline, serves the shared missions
```

### Carried over from the daemon's accounts

#402 keeps these rules from #347 and PR #304 for the team host: at least one admin, no self-removal, scrypt password hashes, and device tokens bound to a person and revoked when that person is removed.

### Dropped from PR #304

The switcher, its sign-in and sign-up screens, the full-window offline screen and Settings → Users.

## 9. What happens to RFC 0001

### Still holds

| RFC 0001                    | What holds                                                                                                                                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| §3.1, sovereign daemons     | Each daemon is the only authority on its data. The client aggregates; there is no hub and no replication between servers (NG1).                                                                                                                                                                                                      |
| §5.1, `hello`               | The first message of every TCP connection. It returns the protocol and daemon versions, `environmentId`, the machine, `capabilities`, `managed` and the connection's scopes.                                                                                                                                                         |
| §4 recommendation 3, scopes | The scope belongs to the command, and the daemon checks it before the handler runs.                                                                                                                                                                                                                                                  |
| §4, threat model            | Anyone who reaches the port with a valid credential can run code as the server's OS user, so access is guarded like SSH. Device tokens, single-use pairing secrets, short WebSocket tickets, `Origin` checks and rate limits stay. A long-lived token never travels in a URL.                                                        |
| §5, reconnection and replay | Events are stored before they are published, and are numbered. After a reconnection the client reads what it missed from its last sequence number, for threads and terminals. A live event is never the source of truth. `packages/client-runtime` reconnects with a jittered, capped backoff that resets after a stable connection. |
| §6, credentials (NG3)       | Agent, forge and Git credentials of the server's owner stay on that server and are not synchronized. A team member's prompts use the member's own credentials instead; how they reach the server is open.                                                                                                                            |
| NG5, no relay               | No relay hosted by Chef.                                                                                                                                                                                                                                                                                                             |

### Dropped or replaced

| RFC 0001                                                 | Now                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| SSH-managed environments (G7, §4 recommendation 1, §7.2) | Dropped. The user installs the daemon and adds the server by address and pairing code. |
| NG4, no multi-user                                       | Replaced by teaming. A server still has one owner; people live in a team.              |
| Several routes per environment (§4 recommendation 2)     | One address per server.                                                                |
| Automatic choice of environment (§3.3)                   | The user picks the server in the composer.                                             |
| Sidebar grouped by environment (step 8)                  | One list; a remote mission shows its server's name.                                    |
| A system Node.js on the host (§7.2)                      | Node.js is bundled.                                                                    |
| Docker as a secondary, later target (§7.8)               | A supported way to run a server.                                                       |
| Update over SSH, optional `self-update` (§7.7, step 19)  | Run the install script again, or pull a new image.                                     |
| Claude Agent SDK, Claude sign-in and session storage     | No longer applies. Chef doesn't use the Claude Agent SDK.                              |

### Not decided by these issues

RFC 0001 also proposed work that #302 and its sub-issues neither adopt nor reject: "Continue on…", which copies a thread's Git state and context to a new thread elsewhere, client-side drafts, per-client subscriptions, a persistent activity feed with ntfy notifications, a daemon-served folder browser, a terminal without a mission, terminal output retention, and keeping a machine awake during a run. This RFC doesn't carry them forward as decisions. Each needs its own issue. "Continue on…" would also have to respect the rule that a mission never moves.

### Effect on RFC 0003

[RFC 0003, mobile app](./0003-mobile.md) builds on RFC 0001. Read its references to `hello`, scopes, pairing and `client-runtime` against this RFC, and its "environments" as servers. The parts that rely on several routes, automatic choice, or the undecided work above have no settled basis. [#351](https://github.com/suiramdev/chef/issues/351) decides what remote clients cover.

## 10. Open questions

These belong to the issues named here, and answers are recorded there first.

**Servers** (#302, #346)

1. Where are the tarballs, install script and Docker image published while the repository is private?

**Teams** (#402)

2. How do a member's own credentials reach a server the member doesn't own?

**Sharing a mission** (#303)

3. Are workbench tabs shared, per user, or split between the two?
4. How are concurrent layout edits resolved? Today the last write wins.
5. Who can share a mission: only the server's owner, or any member it is shared with?
6. What does a share URL grant? Who can use it, does it expire, can it be revoked, and does opening it require joining the team first?
7. What does managing the member list cover: removing members, changing their permissions, transferring ownership?
8. What can a member do in a shared mission: read only, send prompts, approve actions, use the Changes and pull request panes, push Git changes?
9. Who can answer an approval request?
10. Do members see each other's presence or typing in a thread?
11. How do messages from several members reach the mission's owner agent while it works?

## 11. Later work

- Reaching servers from a phone or another computer: [#351](https://github.com/suiramdev/chef/issues/351).
- Routines that run on an always-on server while no client is connected: [#353](https://github.com/suiramdev/chef/issues/353).
- Splitting #402 into implementation issues (team host, joining from the desktop app, linking a server, Settings → Team), with #303 after them.
