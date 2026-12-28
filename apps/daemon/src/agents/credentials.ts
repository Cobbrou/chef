import { randomUUID } from "node:crypto";

import type { Database, StoredCredential } from "@chef/database";
import type {
  AgentCredential,
  CredentialAudience,
  CredentialHolder,
  CredentialRequest,
} from "@chef/domain";
import { log } from "evlog";

import { Redactor, type Secret, shortestSecret } from "../shared/redaction";
import type { SecretStore } from "../shared/secrets";

export interface CredentialAnswer {
  readonly values: Readonly<Record<string, string>>;
  readonly audience: CredentialAudience;
}

export interface AgentCredentials {
  readonly holderId: CredentialHolder;
  list(): Promise<ReadonlyArray<AgentCredential>>;
  environment(command: string): Promise<Readonly<Record<string, string>>>;
  redactor(): Promise<Redactor>;
}

export class CredentialError extends Error {}

const longestValue = 16_384;

const listed = ({ id, name, label, holderId, updatedAt }: StoredCredential): AgentCredential => ({
  id,
  name,
  label,
  holderId,
  updatedAt,
});

const contextOf = ({ holderId, name }: Pick<AgentCredential, "holderId" | "name">) =>
  `agent-credential:${holderId}:${name}`;

const mentions = (command: string, name: string) =>
  new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(command);

export const holderOf = (botId: string | null): CredentialHolder => botId ?? "pi";

export class CredentialVault {
  private readonly opened = new Map<string, { readonly sealed: string; readonly value: string }>();

  constructor(
    private readonly database: Pick<
      Database,
      "credentials" | "saveCredentials" | "deleteCredential"
    >,
    private readonly secrets: Pick<SecretStore, "seal" | "open">,
  ) {}

  async list(): Promise<ReadonlyArray<AgentCredential>> {
    return (await this.database.credentials()).map(listed);
  }

  async save(botId: string | null, request: CredentialRequest, answer: CredentialAnswer) {
    const own = holderOf(botId);
    const holderId = answer.audience === "all" ? "all" : own;
    const updatedAt = new Date().toISOString();

    const entered = request.fields.map(({ name, label }) => {
      const value = answer.values[name]?.trim() ?? "";

      if (!value) throw new CredentialError(`Enter the ${label}, or deny this request.`);

      if (value.length < shortestSecret)
        throw new CredentialError(
          `The ${label} is shorter than ${shortestSecret} characters, too short for Chef to keep it hidden.`,
        );

      if (value.length > longestValue || value.includes("\0"))
        throw new CredentialError(`Chef can't save this ${label}. Check it and try again.`);

      return { name, label, value };
    });

    const sealed = await Promise.all(
      entered.map(async ({ name, label, value }) => ({
        id: randomUUID(),
        name,
        label,
        holderId,
        updatedAt,
        sealed: await this.secrets.seal(value, contextOf({ holderId, name })),
      })),
    ).catch((cause: unknown) => {
      throw new CredentialError(
        "Chef couldn't reach the key that encrypts credentials, so it saved nothing. Unlock your keychain and try again.",
        { cause },
      );
    });

    await this.database.saveCredentials(sealed, holderId === "all" ? own : null);
    log.info({
      action: "credentials_saved",
      audience: answer.audience,
      count: sealed.length,
    });
  }

  async remove(id: string): Promise<void> {
    this.opened.delete(id);

    if (!(await this.database.deleteCredential(id)))
      throw new CredentialError("This credential was already deleted.");
  }

  forAgent(botId: string | null): AgentCredentials {
    const holderId = holderOf(botId);

    return {
      holderId,
      list: async () => (await this.usable(holderId)).map(listed),
      environment: async (command) => {
        const named = (await this.usable(holderId)).filter(({ name }) => mentions(command, name));

        const values = await Promise.all(
          named.map(async (credential) => {
            const value = await this.open(credential);

            if (value === null)
              throw new CredentialError(
                `Chef couldn't decrypt ${credential.name}. Ask the user to enter it again with request_credential, with replace set to true.`,
              );

            return [credential.name, value] as const;
          }),
        );

        return Object.fromEntries(values);
      },
      redactor: () => this.redactor(),
    };
  }

  private async redactor(): Promise<Redactor> {
    const secrets = await Promise.all(
      (await this.database.credentials()).map(async (credential): Promise<Secret[]> => {
        const value = await this.open(credential);

        return value === null ? [] : [{ name: credential.name, value }];
      }),
    );

    return new Redactor(secrets.flat());
  }

  private async usable(holderId: CredentialHolder): Promise<ReadonlyArray<StoredCredential>> {
    const saved = await this.database.credentials();
    const own = saved.filter((credential) => credential.holderId === holderId);
    const names = new Set(own.map(({ name }) => name));

    return [...own, ...saved.filter((item) => item.holderId === "all" && !names.has(item.name))];
  }

  private async open(credential: StoredCredential): Promise<string | null> {
    const cached = this.opened.get(credential.id);

    if (cached?.sealed === credential.sealed) return cached.value;

    return this.secrets.open(credential.sealed, contextOf(credential)).then(
      (value) => {
        this.opened.set(credential.id, { sealed: credential.sealed, value });

        return value;
      },
      () => {
        log.warn({ action: "credential_unreadable", credentialId: credential.id });

        return null;
      },
    );
  }
}
