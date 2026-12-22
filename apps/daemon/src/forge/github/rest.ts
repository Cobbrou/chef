import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Effect, Match, Option, Schema } from "effect";

import { RepositoryError } from "../../projects/repositories";
import { attempt } from "../../shared/errors";
import { forgeProcess } from "../../shared/processes";
import { execute } from "../cli-tools";
import { commandFailure, failureKind } from "./graphql";
import { isRateLimited } from "./watch";

const escapeSequencesFlag = "--allow-escape-sequences";

type RestMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue };

export type JsonBody = { readonly [key: string]: JsonValue };

export const repositoryPath = (repository: string) =>
  `repos/${repository.split("/").map(encodeURIComponent).join("/")}`;

const gh = (
  hostname: string,
  method: RestMethod,
  endpoint: string,
  input: ReadonlyArray<string> = [],
) =>
  forgeProcess(() =>
    execute("gh", ["api", "--hostname", hostname, "--method", method, endpoint, ...input], {
      encoding: "utf8",
      timeout: method === "GET" ? 20000 : 60000,
      maxBuffer: 32 * 1024 * 1024,
      cwd: tmpdir(),
      env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" },
    }),
  ).pipe(Effect.map(({ stdout }) => stdout));

export function rest(
  hostname: string,
  method: RestMethod,
  endpoint: string,
  body?: JsonBody,
): Effect.Effect<string, unknown> {
  if (!body) return gh(hostname, method, endpoint);

  return Effect.acquireUseRelease(
    attempt(() => mkdtemp(path.join(tmpdir(), "chef-gh-"))),
    (directory) => {
      const file = path.join(directory, "body.json");

      return attempt(() => writeFile(file, JSON.stringify(body), { mode: 0o600 })).pipe(
        Effect.andThen(gh(hostname, method, endpoint, ["--input", file])),
      );
    },
    (directory) =>
      attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.ignore),
  );
}

export const restText = (hostname: string, endpoint: string) =>
  gh(hostname, "GET", endpoint).pipe(
    Effect.catchIf(
      (cause) => commandFailure(cause).output.stderr?.includes(escapeSequencesFlag) ?? false,
      () => gh(hostname, "GET", endpoint, [escapeSequencesFlag]),
    ),
  );

export const restJson = <A, I>(
  schema: Schema.Codec<A, I>,
  hostname: string,
  method: RestMethod,
  endpoint: string,
  body?: JsonBody,
) =>
  rest(hostname, method, endpoint, body).pipe(
    Effect.flatMap((stdout) => Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(stdout)),
  );

const RestFailure = Schema.fromJsonString(
  Schema.Struct({
    message: Schema.String,
    errors: Schema.optional(
      Schema.Union([
        Schema.String,
        Schema.Array(
          Schema.Union([
            Schema.String,
            Schema.Struct({
              message: Schema.optional(Schema.NullOr(Schema.String)),
              field: Schema.optional(Schema.NullOr(Schema.String)),
              code: Schema.optional(Schema.NullOr(Schema.String)),
            }),
          ]),
        ),
      ]),
    ),
  }),
);

function restMessage(stdout: string): string | undefined {
  const failure = Schema.decodeUnknownOption(RestFailure)(stdout);

  if (Option.isNone(failure)) return undefined;
  const { message, errors = [] } = failure.value;

  if (Schema.is(Schema.String)(errors)) return errors;

  const reasons = errors.flatMap((error) => {
    if (Schema.is(Schema.String)(error)) return [error];
    if (error.message) return [error.message];

    return error.field && error.code
      ? [`${error.field} is ${error.code.replaceAll("_", " ")}`]
      : [];
  });

  return reasons.length ? reasons.join(", ") : message;
}

export function githubFailure(cause: unknown, hostname: string, doing: string): string {
  if (cause instanceof RepositoryError) return cause.message;

  const { output, errors } = commandFailure(cause);
  const status = /\(HTTP (\d{3})\)/.exec(output.stderr ?? "")?.[1];
  const message =
    errors.find((error) => error.message)?.message ?? restMessage(output.stdout ?? "");

  if (isRateLimited(cause))
    return "GitHub is rate-limiting your account. Wait a few minutes, then try again.";

  return Match.value(failureKind(cause)).pipe(
    Match.when("missing-cli", () => `Install GitHub CLI (gh) to ${doing}.`),
    Match.when("sign-in", () => `Sign in with gh auth login --hostname ${hostname} to ${doing}.`),
    Match.when(
      "not-found",
      () => "GitHub can't find this with your gh sign-in. Check your access.",
    ),
    Match.orElse(() => {
      if (status === "404")
        return "GitHub can't find this with your gh sign-in. Check your access.";

      if (status === "403" || errors.some((error) => error.type === "FORBIDDEN"))
        return `You don't have permission to ${doing} on GitHub.`;

      return message
        ? `GitHub couldn't ${doing}: ${message}`
        : `GitHub couldn't ${doing}. Check your connection, then try again.`;
    }),
  );
}
