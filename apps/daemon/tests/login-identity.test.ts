/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import { piLoginIdentity } from "../src/engines/pi/login-identity";

type Claims = Readonly<Record<string, string | Readonly<Record<string, string>>>>;

const jwt = (claims: Claims) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

const oauth = (access: string) =>
  ({ type: "oauth", access, refresh: "refresh", expires: Date.now() + 60_000 }) as const;

function stub(respond: (request: Request) => Promise<Response>): typeof fetch {
  const fetcher = (input: RequestInfo | URL, init?: RequestInit) =>
    respond(new Request(input, init));

  // SAFETY: the identity lookup only calls fetch(url, init), which this stub answers; fetch's static helpers are never used.
  return fetcher as typeof fetch;
}

const answering = (status: number, body: string) => {
  const calls: Request[] = [];
  const fetcher = stub(async (request) => {
    calls.push(request);

    return new Response(body, { status });
  });

  return { calls, fetcher };
};

test("an Anthropic subscription is named after its account email from the profile endpoint", async () => {
  const { calls, fetcher } = answering(
    200,
    JSON.stringify({
      account: { email: "ada@example.com", uuid: "a" },
      organization: { name: "ada@example.com's Organization" },
    }),
  );

  expect(await piLoginIdentity("anthropic", oauth("sk-ant-oat-token"), fetcher)).toBe(
    "ada@example.com",
  );

  expect(calls.map((call) => [call.url, call.headers.get("authorization")])).toEqual([
    ["https://api.anthropic.com/api/oauth/profile", "Bearer sk-ant-oat-token"],
  ]);
});

test("an Anthropic profile that fails or doesn't carry an email gives no name", async () => {
  for (const [status, body] of [
    [401, '{"error":"unauthorized"}'],
    [200, '{"account":{}}'],
    [200, '{"account":{"email":"not an email"}}'],
    [200, "not json"],
  ] as const)
    expect(
      await piLoginIdentity("anthropic", oauth("token"), answering(status, body).fetcher),
    ).toBeNull();

  const offline = stub(() => Promise.reject(new TypeError("fetch failed")));

  expect(await piLoginIdentity("anthropic", oauth("token"), offline)).toBeNull();
});

test("OpenAI sign-ins read the email from their token without any request", async () => {
  const { calls, fetcher } = answering(500, "{}");

  expect(
    await piLoginIdentity(
      "openai-codex",
      oauth(jwt({ "https://api.openai.com/profile": { email: "grace@example.com" } })),
      fetcher,
    ),
  ).toBe("grace@example.com");

  expect(await piLoginIdentity("openai", oauth(jwt({ email: "linus@example.com" })), fetcher)).toBe(
    "linus@example.com",
  );

  expect(await piLoginIdentity("openai", oauth("opaque-token"), fetcher)).toBeNull();
  expect(calls).toEqual([]);
});

test("API keys and providers without a known identity give no name", async () => {
  const { calls, fetcher } = answering(200, '{"account":{"email":"ada@example.com"}}');

  expect(await piLoginIdentity("anthropic", { type: "api_key", key: "sk" }, fetcher)).toBeNull();
  expect(await piLoginIdentity("github-copilot", oauth("token"), fetcher)).toBeNull();
  expect(await piLoginIdentity("anthropic", undefined, fetcher)).toBeNull();
  expect(calls).toEqual([]);
});
