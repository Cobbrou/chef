import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Effect, Option, Schema } from "effect";

import { attempt, hasErrorCode } from "../../shared/errors";
import { forgeProcess } from "../../shared/processes";
import { execute } from "../cli-tools";

export const CommandOutput = Schema.Struct({
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
});

type JsonValue = string | number | boolean | null | ReadonlyArray<JsonValue> | JsonBody;

export type JsonBody = { readonly [key: string]: JsonValue | undefined };

type GlabRequest = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  fields?: Readonly<Record<string, string>>;
  body?: JsonBody;
  paginate?: boolean;
};

const withBodyFile = <A>(
  body: JsonBody,
  use: (path: string) => Effect.Effect<A, unknown>,
): Effect.Effect<A, unknown> =>
  Effect.acquireUseRelease(
    attempt(() => mkdtemp(join(tmpdir(), "chef-glab-body-"))),
    (directory) => {
      const path = join(directory, "body.json");

      return attempt(() => writeFile(path, JSON.stringify(body), { mode: 0o600 })).pipe(
        Effect.andThen(use(path)),
      );
    },
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  );

const runGlabApi = (
  hostname: string,
  endpoint: string,
  { method = "GET", fields = {}, paginate = false }: GlabRequest,
  input: ReadonlyArray<string> = [],
) =>
  forgeProcess(() =>
    execute(
      "glab",
      [
        "api",
        "--hostname",
        hostname,
        "--method",
        method,
        ...(paginate ? ["--paginate", "--output", "ndjson"] : []),
        ...Object.entries(fields).flatMap(([key, value]) => ["--raw-field", `${key}=${value}`]),
        ...input,
        endpoint,
      ],
      {
        encoding: "utf8",
        timeout: method === "GET" ? 20000 : 60000,
        maxBuffer: 32 * 1024 * 1024,
        cwd: tmpdir(),
        env: { ...process.env, GLAB_CHECK_UPDATE: "false", GLAB_NO_PROMPT: "1", NO_COLOR: "1" },
      },
    ),
  ).pipe(Effect.map(({ stdout }) => stdout));

export const glabApi = (
  hostname: string,
  endpoint: string,
  request: GlabRequest = {},
): Effect.Effect<string, unknown> =>
  request.body
    ? withBodyFile(request.body, (path) =>
        runGlabApi(hostname, endpoint, request, [
          "--input",
          path,
          "--header",
          "Content-Type: application/json",
        ]),
      )
    : runGlabApi(hostname, endpoint, request);

export function parseGlabNdjson(stdout: string): ReadonlyArray<unknown> {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export const glabJson = <A, I>(
  schema: Schema.Codec<A, I>,
  hostname: string,
  endpoint: string,
  request?: GlabRequest,
) =>
  glabApi(hostname, endpoint, request).pipe(
    Effect.flatMap((stdout) =>
      request?.paginate
        ? Schema.decodeUnknownEffect(schema)(parseGlabNdjson(stdout))
        : Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(stdout),
    ),
  );

export function glabFailureKind(
  cause: unknown,
): "missing-cli" | "sign-in" | "not-found" | "forbidden" | "failed" {
  if (hasErrorCode(cause, "ENOENT")) return "missing-cli";
  const output = Schema.decodeUnknownOption(CommandOutput)(cause).pipe(
    Option.getOrElse(() => ({ stdout: undefined, stderr: undefined })),
  );

  const text = `${output.stdout ?? ""}\n${output.stderr ?? ""}`;

  if (/\b401\b|unauthorized|no token found|not authenticated|glab auth login/i.test(text))
    return "sign-in";

  if (/\b404\b|not found/i.test(text)) return "not-found";

  return /\bHTTP 403\b|\b403 forbidden\b/i.test(text) ? "forbidden" : "failed";
}
