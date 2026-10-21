import { execFile } from "node:child_process";
import { lstat, mkdtemp, realpath, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { Effect, Option, Schema, type Scope } from "effect";

import { attempt, noneOnErrorCode } from "../../errors";
import { withoutGitEnvironment } from "../../processes";
import { EngineUnavailable } from "../Engine";
import { ConfigLayers, ManagedProjects, type Json } from "./CodexProtocol";

const execute = promisify(execFile);
const repositoryMarkers = [".git", ".codex"] as const;

export type UntrustedProjects = Readonly<Record<string, { readonly trust_level: "untrusted" }>>;

const unavailable = (message: string) => new EngineUnavailable({ message });

const guarded = <A>(evaluate: () => PromiseLike<A>, message: string) =>
  attempt(evaluate).pipe(Effect.mapError(() => unavailable(message)));

function markAncestors(path: string, projects: Record<string, { trust_level: "untrusted" }>) {
  let current = resolve(path);

  for (;;) {
    if (!Object.hasOwn(projects, current)) projects[current] = { trust_level: "untrusted" };
    const parent = dirname(current);

    if (parent === current) return;
    current = parent;
  }
}

const exists = (path: string) =>
  attempt(() => lstat(path)).pipe(
    noneOnErrorCode("ENOENT"),
    Effect.map(Option.isSome),
    Effect.mapError(() => unavailable(`Chef couldn't inspect ${path} before starting Codex.`)),
  );

const gitTrustRoots = (
  canonicalDirectory: string,
  environment: Readonly<Record<string, string | undefined>>,
): Effect.Effect<readonly string[], EngineUnavailable> =>
  Effect.gen(function* () {
    let ancestor = canonicalDirectory;

    for (;;) {
      if (yield* exists(join(ancestor, ".git"))) {
        const { stdout } = yield* guarded(
          () =>
            execute(
              "git",
              [
                "-C",
                canonicalDirectory,
                "-c",
                "core.fsmonitor=false",
                "worktree",
                "list",
                "--porcelain",
                "-z",
              ],
              { env: withoutGitEnvironment(environment), timeout: 10_000, maxBuffer: 1024 * 1024 },
            ),
          `Chef couldn't read the Git checkout at ${canonicalDirectory} before starting Codex.`,
        );

        const separator = stdout.indexOf("\0");
        const first = separator === -1 ? stdout : stdout.slice(0, separator);

        if (!first.startsWith("worktree "))
          return yield* Effect.fail(
            unavailable("Git did not identify this checkout's trust root."),
          );

        const root = first.slice("worktree ".length);

        return [yield* guarded(() => realpath(root), `Codex can't open the Git checkout ${root}.`)];
      }

      const parent = dirname(ancestor);

      if (parent === ancestor) return [];
      ancestor = parent;
    }
  });

export const neutralBootstrap = (
  environment: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string, EngineUnavailable, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      const temporary =
        process.platform === "win32"
          ? environment.TEMP || environment.TMP || tmpdir()
          : environment.TMPDIR || environment.TMP || environment.TEMP || tmpdir();

      const bootstrap = yield* guarded(
        async () => realpath(await mkdtemp(join(temporary, "chef-codex-"))),
        "Chef couldn't create a temporary directory for Codex. Check the native temporary-directory setting and retry.",
      );

      // SAFETY: a managed layer can override CLI trust before initialize, so the bootstrap must have no discoverable repository layer.
      for (let ancestor = bootstrap; ; ancestor = dirname(ancestor)) {
        for (const marker of repositoryMarkers)
          if (yield* exists(join(ancestor, marker))) {
            yield* attempt(() => rmdir(bootstrap)).pipe(Effect.ignore);

            return yield* Effect.fail(
              unavailable(
                "Codex requires a neutral temporary directory outside repository configuration. Check the native temporary-directory setting and retry.",
              ),
            );
          }

        if (dirname(ancestor) === ancestor) break;
      }

      return bootstrap;
    }),
    (bootstrap) => attempt(() => rmdir(bootstrap)).pipe(Effect.ignore),
  );

export const untrustedProjects = (
  bootstrap: string,
  directories: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): Effect.Effect<UntrustedProjects, EngineUnavailable> =>
  Effect.gen(function* () {
    const projects: Record<string, { trust_level: "untrusted" }> = {};

    for (const path of new Set([bootstrap, ...directories])) {
      markAncestors(path, projects);
      const canonical = yield* guarded(
        () => realpath(path),
        `Codex can't open ${path}. Check that the directory exists.`,
      );

      markAncestors(canonical, projects);

      for (const root of yield* gitTrustRoots(canonical, environment))
        markAncestors(root, projects);
    }

    return projects;
  });

export function projectsOverride(projects: UntrustedProjects): string {
  const table = Object.keys(projects)
    .map((path) => `${JSON.stringify(path)}={trust_level="untrusted"}`)
    .join(",");

  return `projects={${table}}`;
}

const legacyManagedLayers: ReadonlySet<string> = new Set([
  "legacyManagedConfigTomlFromFile",
  "legacyManagedConfigTomlFromMdm",
]);

export const assertGuardHolds = (
  configRead: Json | undefined,
  projects: UntrustedProjects,
): Effect.Effect<void, EngineUnavailable> =>
  Effect.gen(function* () {
    const decoded = Schema.decodeUnknownOption(ConfigLayers)(configRead);

    if (Option.isNone(decoded) || decoded.value.layers === null)
      return yield* Effect.fail(unavailable(incompatibleMessage));

    for (const layer of decoded.value.layers) {
      if (layer.disabledReason != null || !legacyManagedLayers.has(layer.name.type)) continue;
      const managed = Schema.decodeUnknownOption(ManagedProjects)(layer.config);

      if (Option.isNone(managed)) return yield* Effect.fail(unavailable(incompatibleMessage));

      if (
        Object.entries(managed.value.projects ?? {}).some(
          ([path, setting]) =>
            Object.hasOwn(projects, resolve(path)) && setting.trust_level === "trusted",
        )
      )
        return yield* Effect.fail(
          unavailable(
            "Legacy managed Codex configuration overrides Chef's repository isolation. Correct the relevant project trust setting and retry.",
          ),
        );
    }
  });

export const incompatibleMessage =
  "This Codex CLI doesn't support Chef's app-server contract. Update Codex and retry.";
