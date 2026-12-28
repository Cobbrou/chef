import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

import { Match, Schema } from "effect";

const decodeAddress = Schema.decodeUnknownSync(Schema.Struct({ port: Schema.Number }));

const decodeMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
      method: Schema.String,
      params: Schema.optional(
        Schema.Struct({
          protocolVersion: Schema.optional(Schema.String),
          name: Schema.optional(Schema.String),
          arguments: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
        }),
      ),
    }),
  ),
);

export interface SearchCall {
  readonly name: string;
  readonly arguments: Readonly<Record<string, typeof Schema.Json.Type>>;
  readonly apiKey: string | undefined;
}

export async function startSearchMcpServer() {
  const calls: SearchCall[] = [];
  let requests = 0;
  let limited = false;

  const server = createServer((request, response) => {
    void (async () => {
      let body = "";

      for await (const chunk of request) body += String(chunk);

      requests += 1;

      if (request.method !== "POST") return response.writeHead(405).end();

      const { id, method, params } = decodeMessage(body);

      if (id === undefined) return response.writeHead(202).end();

      if (method === "tools/call" && limited) {
        response.writeHead(429, { "content-type": "text/plain" });

        return response.end("Too Many Requests");
      }

      const apiKey = request.headers["x-api-key"];

      if (method === "tools/call")
        calls.push({
          name: params?.name ?? "",
          arguments: params?.arguments ?? {},
          apiKey: Array.isArray(apiKey) ? apiKey[0] : apiKey,
        });

      const result = Match.value(method).pipe(
        Match.when("initialize", () => ({
          protocolVersion: params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "search-fixture", version: "1.0.0" },
        })),
        Match.when("tools/list", () => ({
          tools: ["web_search_exa", "web_fetch_exa"].map((name) => ({
            name,
            inputSchema: { type: "object" },
          })),
        })),
        Match.orElse(() => ({
          content: [{ type: "text", text: `fixture ${params?.name} result` }],
        })),
      );

      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    })().catch(() => response.writeHead(400).end());
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${decodeAddress(server.address()).port}/mcp`;

  return {
    url,
    calls,
    requests: () => requests,
    limit: () => {
      limited = true;
    },
    close: async () => {
      if (!server.listening) return;

      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

export async function pointConnectorsAt(directory: string, urls: ReadonlyMap<string, string>) {
  const name = `Chef-${process.platform}-${process.arch}`;
  const resources =
    process.platform === "darwin"
      ? path.join(directory, name, "Chef.app", "Contents", "Resources")
      : path.join(directory, name, "resources");

  const file = path.join(resources, "marketplace", "connectors.json");
  const catalog = JSON.parse(await readFile(file, "utf8"));
  const missing = new Set(urls.keys());

  for (const connector of catalog.connectors) {
    const url = urls.get(connector.slug);

    if (!url) continue;
    connector.url = url;
    missing.delete(connector.slug);
  }

  if (missing.size > 0) throw new Error(`Unlisted connectors: ${[...missing].join(", ")}`);

  await writeFile(file, JSON.stringify(catalog));
}
