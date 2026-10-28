#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const endpoint = args.at(-1) ?? "";
const hostname = args[args.indexOf("--hostname") + 1] ?? "";
const method = args.includes("--method") ? args[args.indexOf("--method") + 1] : "GET";

appendFileSync(process.env.FAKE_GLAB_LOG, `${JSON.stringify(args)}\n`);

const { mode, routes } = JSON.parse(readFileSync(process.env.FAKE_GLAB_ROUTES, "utf8"));

if (mode === "sign-in") {
  process.stdout.write('{"message":"401 Unauthorized"}');
  process.stderr.write("glab: 401 Unauthorized (HTTP 401)\n");
  process.exit(1);
}

const path = endpoint.split("?")[0];

const keys =
  method === "GET"
    ? [`${hostname} ${endpoint}`, `${hostname} ${path}`]
    : [`${hostname} ${method} ${endpoint}`, `${hostname} ${method} ${path}`];

const body = keys.map((key) => routes[key]).find((value) => value !== undefined);

if (body === undefined) {
  process.stdout.write('{"message":"404 Not Found"}');
  process.stderr.write("glab: 404 Not Found (HTTP 404)\n");
  process.exit(1);
}

if (body?.status >= 400) {
  process.stdout.write(JSON.stringify(body.error));
  process.stderr.write(`glab: HTTP ${body.status}\n`);
  process.exit(1);
}

process.stdout.write(JSON.stringify(body));
