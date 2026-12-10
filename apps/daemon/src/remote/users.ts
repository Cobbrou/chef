import { randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";

import type { Database } from "@chef/database";
import type { User, UserInvite, UserRole } from "@chef/domain";
import {
  type AccountStatus,
  type Device,
  type DevicePlatform,
  inviteSecretPrefix,
  shortCodeAlphabet,
  type SignUpPolicy,
} from "@chef/protocol";
import { log } from "evlog";

import { type ConnectionAccess, roleScopes } from "./access";
import { digest } from "./auth-config";
import { type DeviceRegistry, RemoteAccessError } from "./devices";
import type { FailureLimiter } from "./gate";

const kdf = { N: 32_768, r: 8, p: 1, keyLength: 32 } as const;
const kdfMemory = 64 * 1024 * 1024;

function derive(
  password: string,
  salt: Buffer,
  cost: { readonly N: number; readonly r: number; readonly p: number },
  keyLength: number,
): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();

  scrypt(password, salt, keyLength, { ...cost, maxmem: kdfMemory }, (error, key) =>
    error ? reject(error) : resolve(key),
  );

  return promise;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, kdf, kdf.keyLength);

  return ["scrypt", kdf.N, kdf.r, kdf.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split("$");
  const expected = Buffer.from(key ?? "", "base64");

  if (scheme !== "scrypt" || salt === undefined || expected.length === 0) return false;

  const actual = await derive(
    password,
    Buffer.from(salt, "base64"),
    { N: Number(N), r: Number(r), p: Number(p) },
    expected.length,
  );

  return timingSafeEqual(actual, expected);
}

let decoyHash: Promise<string> | undefined;

function decoy(): Promise<string> {
  decoyHash ??= hashPassword(randomBytes(16).toString("base64"));

  return decoyHash;
}

function newSetupCode(): string {
  const chars = Array.from(
    { length: 12 },
    () => shortCodeAlphabet[randomInt(shortCodeAlphabet.length)],
  ).join("");

  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

const codeAliases: Readonly<Record<string, string>> = { I: "1", L: "1", O: "0" };

function normalizeSetupCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/[ILO]/g, (letter) => codeAliases[letter] ?? letter);
}

export type UserStore = Pick<
  Database,
  | "hasUsers"
  | "users"
  | "userCredentials"
  | "createUser"
  | "setUserRole"
  | "removeUser"
  | "userInvites"
  | "createUserInvite"
  | "revokeUserInvite"
>;

export type UserEvents = {
  readonly userRevoked: (userId: string) => void;
  readonly userRoleChanged: (userId: string) => void;
};

export type SignedIn = { readonly user: User; readonly device: Device; readonly token: string };

type DeviceRequest = {
  readonly deviceName: string;
  readonly platform?: DevicePlatform;
};

export class Users {
  private setupCode: string | null = null;

  constructor(
    private readonly store: UserStore,
    private readonly devices: Pick<DeviceRegistry, "issue" | "revoke">,
    private readonly limiter: FailureLimiter,
    private readonly openSignUp: boolean,
    private readonly events: UserEvents,
  ) {}

  async start(): Promise<string | null> {
    this.setupCode = (await this.store.hasUsers()) ? null : newSetupCode();

    return this.setupCode;
  }

  pendingSetupCode(): string | null {
    return this.setupCode;
  }

  policy(): SignUpPolicy {
    if (this.setupCode !== null) return "setup";

    return this.openSignUp ? "open" : "invite";
  }

  status(user: User | null): AccountStatus {
    return { signUp: this.policy(), signInMethods: [{ type: "password" }], user };
  }

  async signUp(
    input: DeviceRequest & {
      readonly email: string;
      readonly name: string;
      readonly password: string;
      readonly setupCode?: string;
      readonly invite?: string;
    },
    connection: ConnectionAccess,
  ): Promise<SignedIn> {
    const address = connection.ip ?? "";
    this.assertNotLimited(address);

    const setupCode = this.setupCode;
    const admission = (() => {
      if (setupCode !== null) {
        if (
          input.setupCode === undefined ||
          !timingSafeEqual(
            digest(normalizeSetupCode(input.setupCode)),
            digest(normalizeSetupCode(setupCode)),
          )
        ) {
          this.limiter.fail(address);

          throw new RemoteAccessError(
            "This setup code isn't right. Run chef-daemon setup-code on the host to see it.",
            "setup-code-invalid",
          );
        }

        return { kind: "setup" } as const;
      }

      if (input.setupCode !== undefined) {
        this.limiter.fail(address);

        throw new RemoteAccessError(
          "This instance is already set up, so its setup code no longer works.",
          "setup-code-invalid",
        );
      }

      if (input.invite !== undefined && input.invite.startsWith(inviteSecretPrefix))
        return { kind: "invite", secretHash: digest(input.invite).toString("hex") } as const;

      if (input.invite === undefined && this.openSignUp) return { kind: "open" } as const;

      if (input.invite !== undefined) this.limiter.fail(address);

      throw new RemoteAccessError(
        input.invite === undefined
          ? "Signing up on this instance needs an invite from an admin."
          : "This invite isn't valid for this email. Ask an admin for a new one.",
        input.invite === undefined ? "invite-required" : "invite-unknown",
      );
    })();

    const created = await this.store.createUser(
      {
        id: randomUUID(),
        email: input.email.trim(),
        name: input.name.trim(),
        createdAt: new Date().toISOString(),
      },
      await hashPassword(input.password),
      admission,
    );

    if (created.kind === "refused") {
      if (created.reason === "invite-unknown") this.limiter.fail(address);

      throw new RemoteAccessError(
        {
          "setup-done": "This instance is already set up. Sign in instead.",
          "invite-unknown": "This invite isn't valid for this email. Ask an admin for a new one.",
          "invite-required": "Signing up with this email needs the invite an admin sent.",
          "email-taken": "An account already uses this email. Sign in instead.",
        }[created.reason],
        created.reason === "setup-done"
          ? "setup-code-invalid"
          : created.reason === "invite-unknown"
            ? "invite-unknown"
            : created.reason === "invite-required"
              ? "invite-required"
              : "email-taken",
      );
    }

    if (admission.kind === "setup") this.setupCode = null;

    log.info({
      action: "Chef account created",
      admission: admission.kind,
      role: created.user.role,
    });

    return this.signedIn(created.user, input, connection);
  }

  async signIn(
    input: DeviceRequest & { readonly email: string; readonly password: string },
    connection: ConnectionAccess,
  ): Promise<SignedIn> {
    const address = connection.ip ?? "";
    const account = `email:${input.email.trim().toLowerCase()}`;

    this.assertNotLimited(address);
    this.assertNotLimited(account);

    const found = await this.store.userCredentials(input.email);
    const matches = await verifyPassword(input.password, found?.passwordHash ?? (await decoy()));

    if (!found || !matches) {
      this.limiter.fail(address);
      this.limiter.fail(account);

      throw new RemoteAccessError("The email or password isn't right.", "invalid-credentials");
    }

    return this.signedIn(found.user, input, connection);
  }

  async signOut(connection: ConnectionAccess, signedOut: () => void): Promise<void> {
    if (connection.deviceId === null)
      throw new RemoteAccessError(
        "This connection doesn't use a device token, so there's nothing to sign out.",
        "device-unknown",
      );

    await this.devices.revoke(connection.deviceId, signedOut);
  }

  users(): Promise<ReadonlyArray<User>> {
    return this.store.users();
  }

  invites(): Promise<ReadonlyArray<UserInvite>> {
    return this.store.userInvites();
  }

  async invite(email: string, role: UserRole): Promise<{ invite: UserInvite; secret: string }> {
    const secret = inviteSecretPrefix + randomBytes(32).toString("base64url");
    const invite: UserInvite = {
      id: randomUUID(),
      email: email.trim(),
      role,
      createdAt: new Date().toISOString(),
    };

    if (
      (await this.store.createUserInvite(invite, digest(secret).toString("hex"))) === "email-taken"
    )
      throw new RemoteAccessError("An account already uses this email.", "email-taken");

    return { invite, secret };
  }

  async revokeInvite(inviteId: string): Promise<void> {
    if (!(await this.store.revokeUserInvite(inviteId)))
      throw new RemoteAccessError("This invite was already used or revoked.", "invite-unknown");
  }

  async setRole(userId: string, role: UserRole, replied: () => Promise<void>): Promise<void> {
    this.changed(await this.store.setUserRole(userId, role, roleScopes(role)));
    await replied();
    this.events.userRoleChanged(userId);
  }

  async remove(actor: ConnectionAccess, userId: string): Promise<void> {
    if (actor.user?.id === userId)
      throw new RemoteAccessError("You can't remove your own account.", "self-removal");

    this.changed(await this.store.removeUser(userId));
    this.events.userRevoked(userId);
  }

  private changed(change: "changed" | "unknown" | "last-admin"): void {
    if (change === "unknown")
      throw new RemoteAccessError("This user no longer exists.", "user-unknown");

    if (change === "last-admin")
      throw new RemoteAccessError("An instance always keeps at least one admin.", "last-admin");
  }

  private assertNotLimited(key: string): void {
    if (this.limiter.blocked(key))
      throw new RemoteAccessError(
        "Too many attempts. Wait a minute, then try again.",
        "rate-limited",
      );
  }

  private async signedIn(
    user: User,
    input: DeviceRequest,
    connection: ConnectionAccess,
  ): Promise<SignedIn> {
    const { device, token } = await this.devices.issue({
      deviceName: input.deviceName,
      platform: input.platform,
      scopes: roleScopes(user.role),
      clientKind: connection.client?.kind ?? null,
      ip: connection.ip,
      userId: user.id,
    });

    return { user, device, token };
  }
}
