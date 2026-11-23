import type { Credential } from "@earendil-works/pi-ai";
import { Effect, Option, Schema } from "effect";

// SAFETY: the account endpoint Claude Code reads (and the Anthropic auth extension Chef loads); it answers an OAuth bearer token with the account behind it. It is undocumented, so any other answer means no identity rather than a failure.
const anthropicProfileUrl = "https://api.anthropic.com/api/oauth/profile";
const anthropicOAuthBeta = "oauth-2025-04-20";
const profileTimeoutMs = 5000;

const Email = Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/));

const decodeProfile = Schema.decodeUnknownOption(
  Schema.Struct({ account: Schema.Struct({ email: Email }) }),
);

const decodeProfileClaim = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ "https://api.openai.com/profile": Schema.Struct({ email: Email }) }),
  ),
);

const decodeEmailClaim = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ email: Email })),
);

function openAiEmail(token: string): Option.Option<string> {
  const payload = Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8");

  return decodeProfileClaim(payload).pipe(
    Option.map((claims) => claims["https://api.openai.com/profile"].email),
    Option.orElse(() => Option.map(decodeEmailClaim(payload), (claims) => claims.email)),
  );
}

const anthropicEmail = (token: string, fetcher: typeof fetch) =>
  Effect.tryPromise(async () => {
    const response = await fetcher(anthropicProfileUrl, {
      headers: { Authorization: `Bearer ${token}`, "anthropic-beta": anthropicOAuthBeta },
      signal: AbortSignal.timeout(profileTimeoutMs),
    });

    return response.ok ? decodeProfile(await response.json()) : Option.none();
  }).pipe(
    Effect.map(Option.map((profile) => profile.account.email)),
    Effect.orElseSucceed(() => Option.none<string>()),
  );

const identities: Readonly<
  Record<string, (token: string, fetcher: typeof fetch) => Effect.Effect<Option.Option<string>>>
> = {
  anthropic: anthropicEmail,
  openai: (token) => Effect.succeed(openAiEmail(token)),
  "openai-codex": (token) => Effect.succeed(openAiEmail(token)),
};

// SAFETY: the login a subscription sign-in belongs to, used only to name its Chef account; an API key, another provider or any unreadable answer yields null, and the caller keeps the automatic name.
export function piLoginIdentity(
  providerId: string,
  credential: Credential | undefined,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const identity = identities[providerId];

  if (credential?.type !== "oauth" || !identity) return Promise.resolve(null);

  return Effect.runPromise(identity(credential.access, fetcher).pipe(Effect.map(Option.getOrNull)));
}
