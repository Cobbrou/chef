#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const inputPath = valueOf("--input");
const input = inputPath ? JSON.parse(readFileSync(inputPath, "utf8")) : null;
const graphql = args.includes("graphql");
const method = graphql ? "GRAPHQL" : (valueOf("--method") ?? "GET");
const endpoint = graphql ? "graphql" : (args.find((arg) => arg.startsWith("repos/")) ?? "");

appendFileSync(
  process.env.FAKE_GH_LOG,
  `${JSON.stringify({ hostname: valueOf("--hostname"), method, endpoint, args, input, inputPath: inputPath ?? null })}\n`,
);

const {
  mode,
  routes,
  graphql: replies,
} = JSON.parse(readFileSync(process.env.FAKE_GH_ROUTES, "utf8"));

if (mode === "sign-in") {
  process.stderr.write("To get started with GitHub CLI, please run:  gh auth login\n");
  process.exit(4);
}

const request = [...args, input ? JSON.stringify(input) : ""].join("\n");

const reply = graphql
  ? replies.find(({ match }) => match.every((part) => request.includes(part)))?.body
  : routes[`${method} ${endpoint}`];

if (reply === undefined) {
  process.stdout.write('{"message":"Not Found","status":"404"}');
  process.stderr.write("gh: Not Found (HTTP 404)\n");
  process.exit(1);
}

if (reply?.status >= 400) {
  process.stdout.write(JSON.stringify(reply.error));
  process.stderr.write(`gh: ${reply.error.message} (HTTP ${reply.status})\n`);
  process.exit(1);
}

process.stdout.write(endpoint.endsWith("/logs") ? reply : JSON.stringify(reply));

if (graphql && reply?.errors) {
  process.stderr.write(`gh: ${reply.errors[0].message}\n`);
  process.exit(1);
}
