import { randomUUID } from "node:crypto";

import type { Credential, CredentialInfo, CredentialStore } from "@earendil-works/pi-ai";
import { Schema } from "effect";
import { log } from "evlog";

import type { SecretStore } from "../../shared/secrets";
import {
  type ProviderAccountDatabase,
  type ProviderAccounts,
  selectedAccount,
  type StoredProviderAccount,
} from "./provider-accounts";

const StoredCredential = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({
      type: Schema.Literal("api_key"),
      key: Schema.optional(Schema.String),
      env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    }),
    Schema.StructWithRest(
      Schema.Struct({
        type: Schema.Literal("oauth"),
        refresh: Schema.String,
        access: Schema.String,
        expires: Schema.Number,
      }),
      [Schema.Record(Schema.String, Schema.Unknown)],
    ),
  ]),
);

const decodeCredential = Schema.decodeUnknownSync(StoredCredential);
const encodeCredential = Schema.encodeSync(StoredCredential);

const revoked = /invalid_grant|status[=: ]*40[01]|token has been revoked/i;

function rejectedByProvider(cause: unknown): boolean {
  for (let current = cause; current instanceof Error; current = current.cause)
    if (revoked.test(current.message)) return true;

  return false;
}

const keyHint = (credential: Credential): string | null =>
  credential.type === "api_key" &&
  credential.key !== undefined &&
  credential.key.length >= 16 &&
  !/^[!$]/.test(credential.key)
    ? credential.key.slice(-4)
    : null;

// SAFETY: Pi keeps one credential per provider; Chef keeps several and answers with the account selected for the current request or sign-in, or the first usable one. Each credential is sealed whole with the account and provider as AES-GCM context, so a row moved to another account or provider never opens; only its type and the last characters of an API key are stored in the clear.
export class ChefCredentialStore implements CredentialStore {
  private readonly operations = new Map<string, Promise<void>>();

  constructor(
    private readonly database: ProviderAccountDatabase,
    private readonly secrets: SecretStore,
    private readonly accounts: ProviderAccounts,
  ) {}

  async read(providerId: string): Promise<Credential | undefined> {
    const id = selectedAccount(providerId)?.accountId ?? (await this.preferred(providerId))?.id;

    return id === undefined ? undefined : this.open(providerId, id);
  }

  async list(): Promise<readonly CredentialInfo[]> {
    const providers = Map.groupBy(await this.accounts.all(), ({ providerId }) => providerId);

    return [...providers].flatMap(([providerId, accounts]) => {
      const account = this.accounts.preferred(accounts);

      return account ? [{ providerId, type: account.type }] : [];
    });
  }

  modify(
    providerId: string,
    update: (current: Credential | undefined) => Promise<Credential | undefined>,
  ): Promise<Credential | undefined> {
    const target = selectedAccount(providerId);

    return this.serialized(providerId, async () => {
      const stored = await this.accounts.of(providerId);
      const account = target
        ? stored.find(({ id }) => id === target.accountId)
        : this.accounts.preferred(stored);

      const id = account?.id ?? target?.accountId ?? randomUUID();
      const current = account ? await this.open(providerId, id) : undefined;
      const next = await update(current).catch(async (cause: unknown) => {
        if (account && rejectedByProvider(cause)) await this.accounts.signOut(account);

        throw cause;
      });

      if (next === undefined) return current;

      const { agentAccountId } = this.accounts;
      const sealed = await this.secrets.seal(encodeCredential(next), this.context(providerId, id));

      if (
        !(await this.database.saveProviderSecret({
          id,
          agentAccountId,
          providerId,
          name: target?.name ?? `Account ${stored.length + 1}`,
          type: next.type,
          sealed,
        }))
      )
        throw new Error("This Pi account no longer exists.");

      if (next.type === "api_key" || account?.type === "api_key")
        await this.accounts.save({ id }, { hint: keyHint(next) });

      log.info({
        action: "pi_credential_saved",
        agentAccountId,
        providerId,
        accountId: id,
        type: next.type,
      });

      return next;
    });
  }

  delete(providerId: string): Promise<void> {
    const target = selectedAccount(providerId);

    return this.serialized(providerId, async () => {
      const id = target?.accountId ?? (await this.preferred(providerId))?.id;

      if (id === undefined) return;

      const { agentAccountId } = this.accounts;

      await this.database.deleteProviderAccount(agentAccountId, id);
      log.info({ action: "pi_credential_deleted", agentAccountId, providerId, accountId: id });
    });
  }

  private async preferred(providerId: string): Promise<StoredProviderAccount | undefined> {
    return this.accounts.preferred(await this.accounts.of(providerId));
  }

  private async open(providerId: string, id: string): Promise<Credential | undefined> {
    const row = await this.database.providerSecret(id);

    if (!row) return undefined;

    return decodeCredential(
      await this.secrets.open(
        row.sealed,
        this.context(providerId, row.sealedFor === "account" ? id : undefined),
      ),
    );
  }

  private context(providerId: string, id: string | undefined): string {
    const provider = `pi-credential:${this.accounts.agentAccountId}:${providerId}`;

    return id === undefined ? provider : `${provider}:${id}`;
  }

  // SAFETY: CredentialStore requires one writer per provider; OAuth refresh runs inside modify, so two requests never rotate the same token twice.
  private serialized<A>(providerId: string, task: () => Promise<A>): Promise<A> {
    const previous = this.operations.get(providerId) ?? Promise.resolve();
    const run = previous.then(task);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );

    this.operations.set(providerId, settled);
    void settled.then(() => {
      if (this.operations.get(providerId) === settled) this.operations.delete(providerId);
    });

    return run;
  }
}
