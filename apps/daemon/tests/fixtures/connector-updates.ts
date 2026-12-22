import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import type { MarketplaceCatalog, McpServer } from "@chef/domain";
import type { Command, Snapshot } from "@chef/protocol";
import { Schema } from "effect";

import { attempt, runPromise } from "../../src/shared/errors";
import { type DaemonClient, withDaemon } from "./daemon-client";

const decodePort = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }));

const decodeMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
      method: Schema.String,
      params: Schema.optional(Schema.Struct({ protocolVersion: Schema.optional(Schema.String) })),
    }),
  ),
);

type Seen = { readonly path: string; readonly headers: IncomingHttpHeaders };

const json = (
  response: ServerResponse,
  status: number,
  value: typeof Schema.Json.Type,
  headers: Record<string, string> = {},
) => {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(value));
};

async function listen(
  handle: (request: Seen & { url: URL; body: string }, response: ServerResponse) => void,
) {
  const seen: Seen[] = [];
  let base = "";

  const server = createServer((request, response) => {
    void (async () => {
      let body = "";

      for await (const chunk of request) body += String(chunk);

      const entry = { path: request.url ?? "/", headers: request.headers };

      seen.push(entry);
      handle({ ...entry, url: new URL(entry.path, base), body }, response);
    })();
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${decodePort(server.address()).port}`;

  return {
    base,
    seen,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

async function vendor(token: string) {
  const host = await listen(({ url, headers, body }, response) => {
    const { origin, pathname } = url;

    if (pathname.startsWith("/.well-known/oauth-protected-resource"))
      return json(response, 200, {
        resource: `${origin}${pathname.replace("/.well-known/oauth-protected-resource", "")}`,
        authorization_servers: [origin],
      });

    if (pathname === "/.well-known/oauth-authorization-server")
      return json(response, 200, {
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        registration_endpoint: `${origin}/register`,
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });

    if (pathname === "/register")
      return json(response, 201, { ...JSON.parse(body), client_id: "chef-client" });

    if (pathname === "/authorize") {
      const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");

      redirect.searchParams.set("code", "code");
      redirect.searchParams.set("state", url.searchParams.get("state") ?? "");
      response.writeHead(302, { location: redirect.href });

      return response.end();
    }

    if (pathname === "/token")
      return json(response, 200, { access_token: token, token_type: "Bearer", expires_in: 3600 });

    if (pathname.startsWith("/private") && headers.authorization !== `Bearer ${token}`)
      return json(
        response,
        401,
        {},
        {
          "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${pathname}"`,
        },
      );

    if (body === "") return json(response, 405, {});

    const message = decodeMessage(body);

    if (message.id === undefined) {
      response.writeHead(202);

      return response.end();
    }

    return json(response, 200, {
      jsonrpc: "2.0",
      id: message.id,
      result:
        message.method === "initialize"
          ? {
              protocolVersion: message.params?.protocolVersion ?? null,
              capabilities: { tools: {} },
              serverInfo: { name: "vendor", version: "1.0.0" },
            }
          : { tools: [{ name: "search", inputSchema: { type: "object" } }] },
    });
  });

  return host;
}

const logo = '<svg xmlns="http://www.w3.org/2000/svg"/>';

const entry = (slug: string, url: string, more: Record<string, typeof Schema.Json.Type> = {}) => ({
  slug,
  name: slug.toUpperCase(),
  summary: `Use ${slug}`,
  description: `Lets agents use ${slug}.`,
  category: "tools",
  author: "Vendor",
  url,
  signIn: false,
  ...more,
});

const day = (value: number) => `2030-01-0${value}T00:00:00.000Z`;

async function eventually<A>(find: () => Promise<A | undefined>, what: string): Promise<A> {
  const deadline = Date.now() + 15_000;

  for (;;) {
    const found = await find();

    if (found !== undefined) return found;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}.`);
    await delay(25);
  }
}

function controls(client: DaemonClient) {
  const send = async (command: Command): Promise<Snapshot> => {
    const response = await runPromise(client.request(command));

    assert.ok(response.type === "snapshot", JSON.stringify(response).slice(0, 300));

    return response.snapshot;
  };

  const server = async (name: string): Promise<McpServer> => {
    const found = (await send({ type: "snapshot" })).mcpServers.find((item) => item.name === name);

    assert.ok(found, `${name} is connected`);

    return found;
  };

  const marketplace = async (): Promise<MarketplaceCatalog> => {
    const response = await runPromise(client.request({ type: "marketplace" }));

    assert.ok(response.type === "marketplace");

    return response.catalog;
  };

  const until = (name: string, what: string, matches: (server: McpServer) => boolean) =>
    eventually(async () => {
      const found = await server(name);

      return matches(found) ? found : undefined;
    }, `${name}: ${what}`);

  return {
    send,
    server,
    marketplace,
    until,
    settled: (name: string, status: McpServer["status"]["type"]) =>
      until(name, status, (item) => item.status.type === status),
    slugs: async () => (await marketplace()).connectors.map(({ slug }) => slug),
    signIn: async (name: string) => {
      await send({ type: "sign-in-mcp-server", name });

      const url = await eventually(async () => {
        const { status } = await server(name);

        return status.type === "signing-in" ? (status.url ?? undefined) : undefined;
      }, `${name}'s sign-in page`);

      assert.ok((await fetch(url)).ok);

      return until(name, "signed in", (item) => item.signedIn && item.status.type === "connected");
    },
  };
}

const addressOf = ({ transport }: McpServer) => (transport.type === "http" ? transport.url : null);

async function exercise(directory: string) {
  let document: string | null = null;

  const publish = (updatedAt: string, connectors: ReadonlyArray<typeof Schema.Json.Type>) => {
    document = JSON.stringify({
      schemaVersion: 1,
      updatedAt,
      categories: [{ slug: "tools", label: "Tools" }, { label: 3 }],
      connectors,
    });
  };

  const old = await vendor("old-token");
  const next = await vendor("next-token");
  const catalog = await listen(({ url }, response) => {
    if (url.pathname === "/logos/alpha.svg") return response.end(logo);

    response.statusCode = document === null ? 503 : 200;
    response.end(document ?? "");
  });

  const environment = {
    ...process.env,
    CHEF_CONNECTOR_CATALOG_URL: `${catalog.base}/catalog.json`,
    CHEF_CONNECTOR_CATALOG_INTERVAL_MS: "50",
    CHEF_SECRET_STORE: "file",
  };

  const run = (use: (chef: ReturnType<typeof controls>) => Promise<void>) =>
    runPromise(
      withDaemon(directory, environment, (daemon) =>
        attempt(async () => use(controls(await runPromise(daemon.unix())))),
      ),
    );

  const image = {
    path: "logos/alpha.svg",
    sha256: createHash("sha256").update(logo).digest("hex"),
  };

  const alpha = (url: string) => entry("alpha", url, { signIn: true, logo: image });
  const beta = (more = {}) => entry("beta", `${old.base}/beta`, more);

  await run(async (chef) => {
    await eventually(async () => catalog.seen[1], "a second check after a failed one");
    assert.ok((await chef.slugs()).includes("notion"), "the bundled list shows on first start");

    publish(day(1), [
      alpha(`${old.base}/private/v1`),
      beta(),
      entry("gamma", `${old.base}/gamma`),
      entry("delta", `${old.base}/delta`),
      entry("future", `${old.base}/future`, { signIn: "passkey" }),
      entry("insecure", "http://example.com/mcp"),
      entry("elsewhere", `${old.base}/elsewhere`, { category: "unknown" }),
    ]);

    await eventually(
      async () => ((await chef.slugs()).includes("alpha") ? true : undefined),
      "the hosted list",
    );

    assert.deepEqual(await chef.slugs(), ["alpha", "beta", "gamma", "delta"]);
    assert.equal(
      (await chef.marketplace()).connectors[0]?.logo,
      `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`,
    );

    for (const { path: requested, headers } of catalog.seen) {
      assert.ok(["/catalog.json", "/logos/alpha.svg"].includes(requested), requested);
      assert.deepEqual(
        Object.keys(headers).filter((name) =>
          /cookie|authorization|referer|if-|x-|chef/i.test(name),
        ),
        [],
        "a check says nothing about the user",
      );
    }

    for (const slug of ["alpha", "beta", "gamma", "delta"])
      await chef.send({ type: "connect-connector", slug });

    await chef.send({
      type: "create-mcp-server",
      name: "mine",
      description: "Use beta",
      transport: { type: "http", url: `${old.base}/beta`, headers: [] },
      exposure: "codemode",
      enabled: true,
    });

    await chef.send({
      type: "update-mcp-server",
      name: "delta",
      description: "Use delta",
      transport: {
        type: "http",
        url: `${old.base}/delta`,
        headers: [{ name: "X-Team", value: "kitchen" }],
      },
      exposure: "codemode",
    });

    await chef.settled("alpha", "sign-in-required");
    await chef.signIn("alpha");

    publish(day(2), [
      alpha(`${old.base}/private/v2`),
      entry("beta", `${old.base}/beta/v2`, { summary: "Use beta better" }),
      entry("delta", `${old.base}/delta/v2`),
    ]);

    const moved = await chef.until(
      "alpha",
      "the new path",
      (item) => addressOf(item) === `${old.base}/private/v2`,
    );

    assert.equal(moved.connector?.slug, "alpha", "an address change keeps the link");
    assert.equal(moved.connector?.update, null);
    assert.equal((await chef.settled("alpha", "sign-in-required")).signedIn, false);

    const followed = await chef.until(
      "beta",
      "the new path",
      (item) => addressOf(item) === `${old.base}/beta/v2`,
    );

    assert.equal(followed.description, "Use beta better");
    await chef.settled("beta", "connected");
    assert.equal(addressOf(await chef.server("mine")), `${old.base}/beta`);
    assert.equal((await chef.server("mine")).connector, undefined);
    assert.equal(addressOf(await chef.server("delta")), `${old.base}/delta`);
    assert.equal((await chef.server("delta")).connector?.edited, true);
    await chef.send({ type: "check-mcp-server", name: "gamma" });
    await chef.settled("gamma", "connected");
    assert.deepEqual(await chef.slugs(), ["alpha", "beta", "delta"]);
    assert.ok(
      (await chef.marketplace()).retiredConnectors?.some(({ slug }) => slug === "gamma"),
      "a removed connector keeps its name and logo",
    );

    await chef.signIn("alpha");

    publish(day(3), [
      alpha(`${next.base}/private/v3`),
      entry("beta", `${old.base}/beta/v2`, { signIn: true, summary: "Use beta better" }),
      entry("delta", `${next.base}/delta`),
    ]);

    const update = { url: `${next.base}/private/v3`, signIn: true };

    const waiting = await chef.until(
      "alpha",
      "an update to accept",
      (item) => item.connector?.update !== null,
    );

    assert.deepEqual(waiting.connector?.update, update);
    assert.equal(addressOf(waiting), `${old.base}/private/v2`);
    assert.equal(waiting.signedIn, true);
    assert.equal((await chef.server("beta")).connector?.signIn, false);
    assert.deepEqual((await chef.server("beta")).connector?.update, {
      url: `${old.base}/beta/v2`,
      signIn: true,
    });

    await chef.send({ type: "check-mcp-server", name: "alpha" });
    await chef.settled("alpha", "connected");
    assert.deepEqual(next.seen, [], "nothing reaches the new host before the user accepts");

    await assert.rejects(
      chef.send({
        type: "accept-connector-update",
        name: "alpha",
        update: { ...update, url: `${next.base}/other` },
      }),
      /changed since you opened it/,
    );

    await chef.send({ type: "accept-connector-update", name: "alpha", update });

    const accepted = await chef.settled("alpha", "sign-in-required");

    assert.equal(addressOf(accepted), update.url);
    assert.equal(accepted.signedIn, false);
    assert.ok(next.seen.length > 0);
    assert.ok(
      next.seen.every(({ headers }) => headers.authorization === undefined),
      "the old sign-in never reaches the new host",
    );

    for (const invalid of ["{", JSON.stringify({ schemaVersion: 2 })]) {
      const checks = catalog.seen.length;

      document = invalid;
      await eventually(async () => catalog.seen[checks + 2], "checks of an invalid source");
      assert.deepEqual(await chef.slugs(), ["alpha", "beta", "delta"]);
    }

    const checks = catalog.seen.length;

    publish(day(1), [alpha(`${next.base}/private/v0`)]);
    await eventually(async () => catalog.seen[checks + 2], "checks of an older list");
    assert.equal(addressOf(await chef.server("alpha")), update.url);

    const off = await chef.send({ type: "set-connector-updates", automatic: false });

    assert.equal(off.connectorUpdates?.automatic, false);
    assert.equal((await chef.server("beta")).connector?.update, null);
  });

  const requests = catalog.seen.length;

  publish(day(4), [alpha(`${next.base}/private/v4`), beta()]);

  await run(async (chef) => {
    assert.deepEqual(await chef.slugs(), ["alpha", "beta", "delta"], "the last list is kept");
    await chef.send({ type: "check-mcp-server", name: "beta" });
    await chef.settled("beta", "connected");

    assert.equal(catalog.seen.length, requests, "no check runs while updates are off");
    assert.equal(addressOf(await chef.server("alpha")), `${next.base}/private/v3`);
    await chef.send({ type: "set-connector-updates", automatic: true });
    await chef.until(
      "alpha",
      "the update once turned on again",
      (item) => addressOf(item) === `${next.base}/private/v4`,
    );
  });

  for (const server of [catalog, old, next]) server.close();
}

const directory = await mkdtemp(path.join(tmpdir(), "chef-connectors-"));

await exercise(directory).finally(() => rm(directory, { recursive: true, force: true }));

console.log("connector updates: ok");
