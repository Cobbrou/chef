import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";

import { Schema } from "effect";

const decodeAddress = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }));

function json(
  response: ServerResponse,
  status: number,
  value: typeof Schema.Json.Type,
  headers: Record<string, string> = {},
) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(value));
}

const decodeMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
      method: Schema.String,
      params: Schema.optional(Schema.Struct({ protocolVersion: Schema.optional(Schema.String) })),
    }),
  ),
);

function resultOf(method: string, protocolVersion: string | null): typeof Schema.Json.Type {
  if (method === "initialize")
    return {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: "fixture", version: "1.0.0" },
    };

  return method === "tools/list"
    ? { tools: [{ name: "search", inputSchema: { type: "object" } }] }
    : {};
}

export async function startMcpOAuthServer() {
  const token = randomUUID();
  const code = randomUUID();
  let challenge: string | null = null;
  let base = "";

  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? "/", base);
      let body = "";

      for await (const chunk of request) body += String(chunk);

      if (url.pathname.startsWith("/.well-known/oauth-protected-resource"))
        return json(response, 200, { resource: `${base}/mcp`, authorization_servers: [base] });

      if (url.pathname === "/.well-known/oauth-authorization-server")
        return json(response, 200, {
          issuer: base,
          authorization_endpoint: `${base}/authorize`,
          token_endpoint: `${base}/token`,
          registration_endpoint: `${base}/register`,
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none"],
        });

      if (url.pathname === "/register")
        return json(response, 201, { ...JSON.parse(body), client_id: "chef-client" });

      if (url.pathname === "/authorize") {
        const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");

        challenge = url.searchParams.get("code_challenge");
        redirect.searchParams.set("code", code);
        redirect.searchParams.set("state", url.searchParams.get("state") ?? "");
        response.writeHead(302, { location: redirect.href });

        return response.end();
      }

      if (url.pathname === "/token") {
        const form = new URLSearchParams(body);
        const proof = createHash("sha256")
          .update(form.get("code_verifier") ?? "")
          .digest("base64url");

        return form.get("code") === code && proof === challenge
          ? json(response, 200, { access_token: token, token_type: "Bearer", expires_in: 3600 })
          : json(response, 400, { error: "invalid_grant" });
      }

      if (url.pathname === "/mcp" && request.headers.authorization !== `Bearer ${token}`)
        return json(
          response,
          401,
          {},
          {
            "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
          },
        );

      if (!["/mcp", "/open"].includes(url.pathname)) return json(response, 404, {});
      if (request.method !== "POST") return json(response, 405, {});

      const message = decodeMessage(body);

      if (message.id === undefined) {
        response.writeHead(202);

        return response.end();
      }

      return json(response, 200, {
        jsonrpc: "2.0",
        id: message.id,
        result: resultOf(message.method, message.params?.protocolVersion ?? null),
      });
    })();
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = decodeAddress(server.address());

  base = `http://127.0.0.1:${port}`;

  return {
    protectedUrl: `${base}/mcp`,
    openUrl: `${base}/open`,
    missingUrl: `${base}/missing`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
