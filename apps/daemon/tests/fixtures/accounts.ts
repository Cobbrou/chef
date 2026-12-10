import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { protocolVersion, type Response } from "@chef/protocol";
import { Effect, Schedule, Schema } from "effect";
import WebSocket from "ws";

import { type Daemon, type DaemonClient, open, withDaemon } from "./daemon-client";

const port = 20_000 + Math.floor(Math.random() * 20_000);
const address = `127.0.0.1:${port}`;

const environment: NodeJS.ProcessEnv = { ...process.env, CHEF_DAEMON_TCP: address };

delete environment.CHEF_DAEMON_TOKEN;

delete environment.CHEF_DAEMON_MANAGED;

delete environment.CHEF_SIGN_UP;

const hello = {
  type: "hello",
  protocolVersion,
  client: { kind: "desktop", version: "test" },
} as const;

const device = { deviceName: "Laptop" } as const;

const eventually = (description: string, check: () => boolean) =>
  Effect.suspend(() =>
    check() ? Effect.void : Effect.fail(new Error(`Still waiting: ${description}`)),
  ).pipe(Effect.retry({ schedule: Schedule.spaced("50 millis"), times: 200 }));

function reply<Type extends Response["type"]>(
  response: Response,
  type: Type,
): Extract<Response, { type: Type }> {
  if (response.type !== type) assert.fail(`Expected ${type}, got ${JSON.stringify(response)}`);

  // SAFETY: the type tag was just checked against the expected one.
  return response as Extract<Response, { type: Type }>;
}

function errorCode(response: Response): string | undefined {
  return response.type === "error" ? (response.code ?? response.message) : undefined;
}

const connect = (bearer?: string) =>
  Effect.tryPromise({
    try: () =>
      open(
        () =>
          new WebSocket(`ws://${address}/`, {
            headers: bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` },
          }),
      ),
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  });

const decodeTicketBody = Schema.decodeUnknownSync(
  Schema.Struct({ ticket: Schema.optional(Schema.String), error: Schema.optional(Schema.String) }),
);

const ticket = (bearer: string) =>
  Effect.promise(async () => {
    const response = await fetch(`http://${address}/v1/ws-ticket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}` },
    });

    return { status: response.status, error: decodeTicketBody(await response.json()).error };
  });

const greeted = (client: DaemonClient) =>
  Effect.gen(function* () {
    return { client, hello: reply(yield* client.request(hello), "hello") };
  });

const guest = () => Effect.flatMap(connect(), greeted);

const signedIn = (token: string) => Effect.flatMap(connect(token), greeted);

const isRefused = (response: Response) =>
  response.type === "error" && response.message.includes("isn't allowed");

const readSetupCode = (daemon: Daemon) =>
  Effect.gen(function* () {
    const local = yield* daemon.unix();
    const code = reply(yield* local.request({ type: "setup-code" }), "setup-code").code;
    local.close();

    return code;
  });

const missionIds = (response: Response) =>
  reply(response, "snapshot").snapshot.missions.map((mission) => mission.id);

const sqlite = (dataDir: string, statement: string, ...values: ReadonlyArray<string>) => {
  const database = new DatabaseSync(path.join(dataDir, "chef.sqlite"));
  database.prepare(statement).run(...values);
  database.close();
};

const StoredScopes = Schema.Array(Schema.Struct({ scopes: Schema.String }));

const storedScopes = (dataDir: string, userId: string) => {
  const database = new DatabaseSync(path.join(dataDir, "chef.sqlite"));
  const rows = Schema.decodeUnknownSync(StoredScopes)(
    database
      .prepare("SELECT scopes FROM devices WHERE user_id = ? AND revoked_at IS NULL")
      .all(userId),
  );

  database.close();

  return rows.map((row) => row.scopes);
};

await Effect.runPromise(
  Effect.acquireUseRelease(
    Effect.promise(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-accounts-")))),
    (root) =>
      Effect.gen(function* () {
        const dataDir = path.join(root, "data");
        const home = path.join(root, "home");
        const repository = path.join(root, "repository");
        yield* Effect.promise(async () => {
          await mkdir(home, { recursive: true });
          await mkdir(repository, { recursive: true });
          await writeFile(path.join(repository, "README.md"), "Accounts\n");
        });

        for (const args of [
          ["init", "-q", "-b", "main"],
          ["add", "."],
          ["commit", "-q", "-m", "Initial commit"],
        ])
          execFileSync(
            "git",
            [
              "-c",
              "user.name=Chef",
              "-c",
              "user.email=chef@example.invalid",
              "-C",
              repository,
              ...args,
            ],
            { stdio: "ignore" },
          );

        const isolated = {
          ...environment,
          HOME: home,
          XDG_CONFIG_HOME: path.join(home, ".config"),
        };

        const first = yield* withDaemon(dataDir, isolated, (daemon) =>
          Effect.gen(function* () {
            const local = yield* daemon.unix();
            const localHello = reply(yield* local.request(hello), "hello");

            assert.deepEqual(localHello.scopes, ["admin"]);
            assert.equal(localHello.account, undefined, "the local socket has no accounts");
            assert.equal(
              isRefused(
                yield* local.request({
                  type: "sign-in",
                  email: "alice@example.com",
                  password: "whatever1",
                  ...device,
                }),
              ),
              true,
              "the local socket can't sign in",
            );

            const setupCode = yield* readSetupCode(daemon);
            assert.ok(setupCode, "a fresh instance has a setup code");

            const stranger = yield* guest();
            assert.deepEqual(stranger.hello.scopes, []);
            assert.deepEqual(stranger.hello.account, {
              signUp: "setup",
              signInMethods: [{ type: "password" }],
              user: null,
            });

            assert.equal(isRefused(yield* stranger.client.request({ type: "snapshot" })), true);

            const alice = {
              type: "sign-up",
              email: "Alice@Example.com",
              name: "Alice",
              password: "correct horse",
              ...device,
            } as const;

            assert.equal(
              errorCode(yield* stranger.client.request(alice)),
              "setup-code-invalid",
              "the first account needs the setup code",
            );

            assert.equal(
              errorCode(yield* stranger.client.request({ ...alice, setupCode: "AAAA-BBBB-CCCC" })),
              "setup-code-invalid",
            );

            const created = reply(
              yield* stranger.client.request({ ...alice, setupCode: setupCode.toLowerCase() }),
              "signed-in",
            );

            assert.equal(created.user.role, "admin", "the first account is the admin");
            assert.deepEqual(created.device.scopes, [
              "read",
              "operate",
              "git",
              "terminal",
              "admin",
            ]);

            assert.ok(created.token.startsWith("cdt_"));

            assert.equal(
              errorCode(
                yield* stranger.client.request({
                  ...alice,
                  email: "mallory@example.com",
                  setupCode,
                }),
              ),
              "setup-code-invalid",
              "the setup code works once",
            );

            assert.equal(yield* readSetupCode(daemon), null);

            const late = yield* guest();
            assert.equal(late.hello.account?.signUp, "invite");
            assert.equal(
              errorCode(
                yield* late.client.request({
                  type: "sign-up",
                  email: "mallory@example.com",
                  name: "Mallory",
                  password: "let me in!",
                  ...device,
                }),
              ),
              "invite-required",
              "sign-up is invite-only after setup",
            );

            const admin = yield* signedIn(created.token);
            assert.deepEqual(admin.hello.account?.user, created.user);
            assert.deepEqual(admin.hello.scopes, created.device.scopes);

            assert.equal(
              errorCode(
                yield* admin.client.request({ type: "remove-user", userId: created.user.id }),
              ),
              "self-removal",
            );

            assert.equal(
              errorCode(
                yield* admin.client.request({
                  type: "set-user-role",
                  userId: created.user.id,
                  role: "member",
                }),
              ),
              "last-admin",
            );

            assert.equal(
              errorCode(
                yield* admin.client.request({
                  type: "invite-user",
                  email: "alice@example.com",
                  role: "member",
                }),
              ),
              "email-taken",
              "one account per email, compared case-insensitively",
            );

            const bobInvite = reply(
              yield* admin.client.request({
                type: "invite-user",
                email: "bob@example.com",
                role: "member",
              }),
              "user-invited",
            );

            const carolInvite = reply(
              yield* admin.client.request({
                type: "invite-user",
                email: "carol@example.com",
                role: "admin",
              }),
              "user-invited",
            );

            const daveInvite = reply(
              yield* admin.client.request({
                type: "invite-user",
                email: "dave@example.com",
                role: "member",
              }),
              "user-invited",
            );

            assert.deepEqual(
              reply(
                yield* admin.client.request({
                  type: "revoke-user-invite",
                  inviteId: daveInvite.invite.id,
                }),
                "user-invites",
              ).invites.map((invite) => invite.email),
              ["bob@example.com", "carol@example.com"],
            );

            const bobSignUp = {
              type: "sign-up",
              email: "bob@example.com",
              name: "Bob",
              password: "bob's password",
              ...device,
            } as const;

            assert.equal(
              errorCode(yield* late.client.request({ ...bobSignUp, invite: carolInvite.secret })),
              "invite-unknown",
              "an invite only admits its own email",
            );

            assert.equal(
              errorCode(
                yield* late.client.request({
                  ...bobSignUp,
                  email: "dave@example.com",
                  invite: daveInvite.secret,
                }),
              ),
              "invite-unknown",
              "a revoked invite no longer admits",
            );

            const bob = reply(
              yield* late.client.request({ ...bobSignUp, invite: bobInvite.secret }),
              "signed-in",
            );

            assert.equal(bob.user.role, "member", "the invite sets the role");
            assert.deepEqual(bob.device.scopes, ["read", "operate", "git", "terminal"]);

            assert.equal(
              errorCode(yield* late.client.request({ ...bobSignUp, invite: bobInvite.secret })),
              "email-taken",
            );

            const carol = reply(
              yield* late.client.request({
                type: "sign-up",
                email: "carol@example.com",
                name: "Carol",
                password: "carol's password",
                invite: carolInvite.secret,
                ...device,
              }),
              "signed-in",
            );

            assert.equal(carol.user.role, "admin");

            assert.equal(
              errorCode(
                yield* late.client.request({
                  type: "sign-in",
                  email: "bob@example.com",
                  password: "not bob's password",
                  ...device,
                }),
              ),
              "invalid-credentials",
            );

            const bobAgain = reply(
              yield* late.client.request({
                type: "sign-in",
                email: "BOB@example.com",
                password: "bob's password",
                deviceName: "Phone",
              }),
              "signed-in",
            );

            assert.equal(
              bobAgain.user.id,
              bob.user.id,
              "signing in issues a token tied to the user",
            );

            assert.notEqual(bobAgain.token, bob.token);

            const member = yield* signedIn(bob.token);
            assert.deepEqual(member.hello.scopes, ["read", "operate", "git", "terminal"]);
            assert.equal(member.hello.account?.user?.role, "member");

            const memberSnapshot = reply(
              yield* member.client.request({ type: "snapshot" }),
              "snapshot",
            ).snapshot;

            const agentAccountId = memberSnapshot.agentAccounts.find(
              (account) => account.harnessId === "pi",
            )?.id;

            assert.ok(agentAccountId);

            const adminOnly = [
              yield* member.client.request({
                type: "set-agent-account-title-model",
                agentAccountId,
                model: null,
              }),
              yield* member.client.request({
                type: "sign-out-agent-account-provider",
                agentAccountId,
                providerId: "anthropic",
              }),
              yield* member.client.request({
                type: "create-bot",
                name: "Sous",
                title: "Sous chef",
                description: "Helps.",
                instructions: "Help.",
                harnessId: "pi",
                approvalMode: "ask",
                availability: { type: "everywhere" },
              }),
              yield* member.client.request({
                type: "create-mcp-server",
                name: "files",
                description: "Files",
                transport: { type: "stdio", command: "true", args: [], cwd: null, env: [] },
                exposure: "direct",
                enabled: false,
              }),
              yield* member.client.request({
                type: "create-skill",
                name: "taste",
                description: "Tastes.",
                content: "Taste it.",
              }),
              yield* member.client.request({
                type: "install-pi-package",
                source: "npm:@example/pi-package",
              }),
              yield* member.client.request({
                type: "invite-user",
                email: "eve@example.com",
                role: "admin",
              }),
              yield* member.client.request({ type: "list-user-invites" }),
              yield* member.client.request({ type: "list-devices" }),
            ];

            assert.deepEqual(
              adminOnly.map(isRefused),
              adminOnly.map(() => true),
              JSON.stringify(adminOnly),
            );

            assert.deepEqual(
              reply(yield* member.client.request({ type: "list-users" }), "users").users.map(
                (user) => user.name,
              ),
              ["Alice", "Bob", "Carol"],
              "members can list users",
            );

            const project = reply(
              yield* member.client.request({
                type: "create-project",
                name: "Shared",
                sources: [{ type: "local", path: repository }],
              }),
              "project-created",
            );

            assert.ok(
              reply(
                yield* admin.client.request({ type: "snapshot" }),
                "snapshot",
              ).snapshot.projects.some((item) => item.id === project.projectId),
              "projects are shared",
            );

            const startMission = (prompt: string) =>
              ({
                type: "start-mission",
                projectId: null,
                agentAccountId,
                model: null,
                effort: null,
                approvalMode: "ask",
                mode: "worktree",
                prompt,
                context: { mentions: [], attachmentIds: [] },
              }) as const;

            const bobMission = reply(
              yield* member.client.request(startMission("Bob's mission")),
              "mission-started",
            );

            assert.deepEqual(
              bobMission.snapshot.missions.map((mission) => mission.id),
              [bobMission.missionId],
            );

            const aliceMission = reply(
              yield* admin.client.request(startMission("Alice's mission")),
              "mission-started",
            );

            assert.deepEqual(
              aliceMission.snapshot.missions.map((mission) => mission.id),
              [aliceMission.missionId],
              "admins see only their own missions too",
            );

            const localMission = reply(
              yield* local.request(startMission("Local mission")),
              "mission-started",
            );

            assert.deepEqual(missionIds(yield* member.client.request({ type: "snapshot" })), [
              bobMission.missionId,
            ]);

            assert.deepEqual(
              new Set(missionIds(yield* local.request({ type: "snapshot" }))),
              new Set([bobMission.missionId, aliceMission.missionId, localMission.missionId]),
              "the local socket sees every mission",
            );

            const bobThread = reply(
              yield* member.client.request({ type: "thread", missionId: bobMission.missionId }),
              "thread-state",
            );

            assert.deepEqual(
              bobThread.events.find((event) => event.type === "message-start")?.author,
              { type: "person", personId: bob.user.id, name: "Bob" },
              "a signed-in user's message carries their personId and name",
            );

            assert.equal(
              bobThread.mission.createdBy,
              bob.user.id,
              "a mission records the user who created it",
            );

            const foreign = [
              yield* member.client.request({ type: "thread", missionId: aliceMission.missionId }),
              yield* member.client.request({
                type: "rename-mission",
                missionId: aliceMission.missionId,
                name: "Mine now",
              }),
              yield* member.client.request({
                type: "send-message",
                missionId: localMission.missionId,
                prompt: "Hello?",
                model: null,
                effort: null,
                approvalMode: "ask",
                context: { mentions: [], attachmentIds: [] },
              }),
              yield* member.client.request({
                type: "open-terminal",
                missionId: aliceMission.missionId,
                cols: 80,
                rows: 24,
              }),
              yield* member.client.request({
                type: "set-thread-read",
                missionId: bobMission.missionId,
                threadId: aliceMission.threadId,
                read: true,
              }),
              yield* admin.client.request({ type: "thread", missionId: bobMission.missionId }),
            ];

            assert.deepEqual(
              foreign.map(
                (response) =>
                  response.type === "error" && /no longer exists/.test(response.message),
              ),
              foreign.map(() => true),
              JSON.stringify(foreign),
            );

            yield* eventually("Alice's thread events", () =>
              admin.client.pushes.some(
                (push) =>
                  push.type === "thread-event" && push.event.missionId === aliceMission.missionId,
              ),
            );

            const leaked = member.client.pushes.filter(
              (push) =>
                (push.type === "thread-event" && push.event.missionId !== bobMission.missionId) ||
                (push.type === "snapshot-changed" &&
                  push.snapshot.missions.some((mission) => mission.id !== bobMission.missionId)),
            );

            assert.deepEqual(leaked, [], "pushes never carry another user's missions");
            assert.ok(
              local.pushes.some(
                (push) =>
                  push.type === "thread-event" && push.event.missionId === bobMission.missionId,
              ),
              "the local socket still receives every thread event",
            );

            const phone = yield* signedIn(bobAgain.token);
            const signOut = yield* phone.client.request({ type: "sign-out" });
            assert.equal(signOut.type, "ack");
            assert.equal(
              yield* Effect.promise(() => phone.client.closed),
              4401,
              "signing out disconnects",
            );

            assert.deepEqual(yield* ticket(bobAgain.token), { status: 401, error: "revoked" });

            const carolSession = yield* signedIn(carol.token);
            reply(
              yield* carolSession.client.request({
                type: "set-user-role",
                userId: created.user.id,
                role: "member",
              }),
              "users",
            );

            assert.equal(
              yield* Effect.promise(() => admin.client.closed),
              1012,
              "a role change reconnects the user with new scopes",
            );

            const demoted = yield* signedIn(created.token);
            assert.equal(demoted.hello.scopes.includes("admin"), false);
            assert.ok(
              storedScopes(dataDir, created.user.id).every((scopes) => !scopes.includes("admin")),
              "a demoted user's tokens lose admin on disk too, so an older daemon can't grant it",
            );

            assert.equal(
              isRefused(yield* demoted.client.request({ type: "list-user-invites" })),
              true,
            );

            reply(
              yield* carolSession.client.request({
                type: "set-user-role",
                userId: created.user.id,
                role: "admin",
              }),
              "users",
            );

            assert.equal(
              reply(
                yield* carolSession.client.request({
                  type: "set-user-role",
                  userId: carol.user.id,
                  role: "member",
                }),
                "users",
              ).users.find((user) => user.id === carol.user.id)?.role,
              "member",
              "an admin may step down while another admin remains",
            );

            assert.equal(yield* Effect.promise(() => carolSession.client.closed), 1012);

            const restored = yield* signedIn(created.token);
            assert.equal(restored.hello.scopes.includes("admin"), true);

            reply(
              yield* restored.client.request({ type: "remove-user", userId: bob.user.id }),
              "users",
            );

            assert.equal(
              yield* Effect.promise(() => member.client.closed),
              4401,
              "removing a user disconnects them at once",
            );

            assert.deepEqual(yield* ticket(bob.token), { status: 401, error: "revoked" });
            assert.equal(
              errorCode(
                yield* late.client.request({
                  type: "sign-in",
                  email: "bob@example.com",
                  password: "bob's password",
                  ...device,
                }),
              ),
              "invalid-credentials",
              "a removed user can't sign in again",
            );

            const restoredDevices = reply(
              yield* restored.client.request({ type: "list-devices" }),
              "devices",
            ).devices;

            assert.equal(
              restoredDevices.some((item) => item.userId === bob.user.id),
              false,
              "a removed user's devices are revoked",
            );

            local.close();
            late.client.close();
            stranger.client.close();
            restored.client.close();

            return { alice: created, carol, aliceMission };
          }),
        );

        sqlite(
          dataDir,
          "UPDATE devices SET last_seen_at = ? WHERE user_id = ?",
          new Date(Date.now() - 31 * 24 * 60 * 60_000).toISOString(),
          first.carol.user.id,
        );

        yield* withDaemon(dataDir, { ...isolated, CHEF_SIGN_UP: "open" }, (daemon) =>
          Effect.gen(function* () {
            assert.equal(yield* readSetupCode(daemon), null, "a set-up instance prints no code");

            const expired = yield* Effect.flip(connect(first.carol.token));
            assert.match(expired.message, /401/);
            assert.deepEqual(
              yield* ticket(first.carol.token),
              { status: 401, error: "token-expired" },
              "a token unused for 30 days is refused",
            );

            const alice = yield* signedIn(first.alice.token);
            assert.deepEqual(
              missionIds(yield* alice.client.request({ type: "snapshot" })),
              [first.aliceMission.missionId],
              "ownership survives a restart",
            );

            const visitor = yield* guest();
            assert.equal(visitor.hello.account?.signUp, "open");

            const dave = reply(
              yield* visitor.client.request({
                type: "sign-up",
                email: "dave@example.com",
                name: "Dave",
                password: "dave's password",
                ...device,
              }),
              "signed-in",
            );

            assert.equal(dave.user.role, "member", "open sign-up creates members");

            const erinInvite = reply(
              yield* alice.client.request({
                type: "invite-user",
                email: "erin@example.com",
                role: "admin",
              }),
              "user-invited",
            );

            const erin = {
              type: "sign-up",
              email: "erin@example.com",
              name: "Erin",
              password: "erin's password",
              ...device,
            } as const;

            assert.equal(
              errorCode(yield* visitor.client.request(erin)),
              "invite-required",
              "an invited email signs up with its invite, even when sign-up is open",
            );

            assert.equal(
              reply(
                yield* visitor.client.request({ ...erin, invite: erinInvite.secret }),
                "signed-in",
              ).user.role,
              "admin",
            );

            assert.equal(
              errorCode(
                yield* visitor.client.request({
                  type: "sign-up",
                  email: "bob@example.com",
                  name: "Bob",
                  password: "bob's password",
                  ...device,
                }),
              ),
              "invite-required",
              "a removed user can't come back through open sign-up",
            );

            const attempts: Array<string | undefined> = [];

            for (let attempt = 0; attempt < 21; attempt += 1)
              attempts.push(
                errorCode(
                  yield* visitor.client.request({
                    type: "sign-in",
                    email: "dave@example.com",
                    password: `wrong-${attempt}`,
                    ...device,
                  }),
                ),
              );

            assert.ok(attempts.slice(0, 18).every((code) => code === "invalid-credentials"));
            assert.equal(attempts.at(-1), "rate-limited", "repeated sign-in attempts are limited");

            visitor.client.close();
            alice.client.close();
          }),
        );
      }),
    (root) => Effect.promise(() => rm(root, { recursive: true, force: true })),
  ),
);

console.log("Accounts: setup code, invites, roles, device tokens and mission ownership hold.");
