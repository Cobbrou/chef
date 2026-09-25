import { spawn } from "node:child_process";
import { lstat, mkdir, realpath, rm } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";

import type { ForgeProvider, RepositoryLocation } from "@chef/domain";
import type { RepositorySource, RequestField } from "@chef/protocol";
import { Effect, Match, Option } from "effect";

import { attempt, isSystemError, runPromise } from "./errors";
import { execute, repositoryFromForge } from "./tools";

export class RepositoryError extends Error {
  constructor(
    message: string,
    readonly field?: RequestField,
  ) {
    super(message);
  }
}

function gitEnvironment(): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
    GIT_TERMINAL_PROMPT: "0",
    GH_PROMPT_DISABLED: "1",
    GCM_INTERACTIVE: "never",
  };
}

const parseUrl = Option.liftThrowable((input: string) => new URL(input));

function remoteMetadata(
  remote: string | undefined,
): Pick<RepositoryLocation, "remoteUrl" | "provider" | "owner" | "avatarUrl"> {
  const none = { remoteUrl: null, provider: null, owner: null, avatarUrl: null };

  if (!remote) return none;
  const scp = /^(?:[^@/:]+@)?([^/:]+):(.+)$/.exec(remote);

  return parseUrl(scp && !remote.includes("://") ? `ssh://${scp[1]}/${scp[2]}` : remote).pipe(
    Option.filter((url) => ["https:", "http:", "ssh:", "git:"].includes(url.protocol)),
    Option.match({
      onNone: () => none,
      onSome: (url) => {
        url.username = "";
        url.password = "";
        url.search = "";
        url.hash = "";
        const provider = Match.value(url.hostname).pipe(
          Match.withReturnType<ForgeProvider | null>(),
          Match.when("github.com", () => "github"),
          Match.when("gitlab.com", () => "gitlab"),
          Match.orElse(() => null),
        );

        return {
          remoteUrl: url.href,
          provider,
          owner: provider
            ? url.pathname.split("/").filter(Boolean).slice(0, -1).join("/") || null
            : null,
          avatarUrl: null,
        };
      },
    }),
  );
}

export function inspectRepository(
  input: string,
  knownProvider?: ForgeProvider,
): Promise<RepositoryLocation> {
  const git = (directory: string, ...args: string[]) =>
    attempt(() =>
      execute("git", ["--no-optional-locks", "-C", directory, ...args], {
        env: gitEnvironment(),
        encoding: "utf8",
        timeout: 5000,
        maxBuffer: 1024 * 1024,
      }),
    ).pipe(Effect.map(({ stdout }) => stdout.replace(/\r?\n$/, "")));

  const inspection = Effect.gen(function* () {
    const directory = yield* attempt(() => realpath(input));

    if ((yield* git(directory, "rev-parse", "--is-inside-work-tree")) !== "true") {
      return yield* Effect.fail(
        new RepositoryError(
          "Choose a Git repository with a working tree, not its metadata or a bare repository.",
          "path",
        ),
      );
    }

    const topLevel = yield* git(directory, "rev-parse", "--show-toplevel");
    const repositoryPath = yield* attempt(() => realpath(topLevel));
    const commonDirectory = yield* git(
      directory,
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    );

    const gitDirectory = yield* attempt(() => realpath(commonDirectory));
    const remote = yield* git(directory, "config", "--get", "remote.origin.url").pipe(
      Effect.option,
    );

    const repository: RepositoryLocation = {
      name: basename(repositoryPath),
      repositoryPath,
      gitDirectory,
      ...remoteMetadata(Option.getOrUndefined(remote)),
    };

    if (!knownProvider || !repository.remoteUrl) return repository;
    const remoteUrl = repository.remoteUrl;
    const forgeUrl = yield* Effect.try({ try: () => new URL(remoteUrl), catch: (cause) => cause });
    const metadata = Option.getOrUndefined(
      yield* attempt(() => repositoryFromForge(knownProvider, forgeUrl)).pipe(Effect.option),
    );

    const safeAvatarUrl = parseUrl(metadata?.avatarUrl ?? "").pipe(
      Option.filter(
        (avatar) => avatar.protocol === "https:" && !avatar.username && !avatar.password,
      ),
      Option.map((avatar) => {
        avatar.search = "";
        avatar.hash = "";

        return avatar.href;
      }),
      Option.getOrNull,
    );

    return {
      ...repository,
      provider: knownProvider,
      owner: metadata?.owner ?? repository.owner,
      avatarUrl: safeAvatarUrl,
    };
  });

  return runPromise(
    isAbsolute(input)
      ? inspection.pipe(
          Effect.mapError((failure) =>
            Match.value(failure).pipe(
              Match.when(Match.instanceOf(RepositoryError), (error) => error),
              Match.when(
                (cause: unknown) =>
                  isSystemError(cause) && cause.code === "ENOENT" && cause.syscall === "spawn git",
                () => new RepositoryError("Git not found. Install Git to import a project."),
              ),
              Match.orElse(
                () =>
                  new RepositoryError(
                    "This path isn't a usable Git repository. Check the folder and its access permissions.",
                    "path",
                  ),
              ),
            ),
          ),
        )
      : Effect.fail(
          new RepositoryError("Enter the absolute path to a local Git repository.", "path"),
        ),
  );
}

async function cloneRepository(
  source: Extract<RepositorySource, { type: "clone" }>,
  destination: string,
  signal: AbortSignal,
): Promise<void> {
  const cli = Match.value(source.provider).pipe(
    Match.when("github", () => "gh"),
    Match.when("gitlab", () => "glab"),
    Match.when("git", () => "git"),
    Match.exhaustive,
  );

  const args =
    cli === "git"
      ? ["clone", "--", source.url, destination]
      : ["repo", "clone", source.url, destination];

  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(cli, args, {
      env: gitEnvironment(),
      stdio: "ignore",
      detached: process.platform !== "win32",
    });

    const stop = () => {
      if (child.pid === undefined) return;
      const pid = process.platform === "win32" ? child.pid : -child.pid;

      // The process may have just exited.
      Effect.runSync(Effect.ignore(Effect.try(() => process.kill(pid, "SIGKILL"))));
    };

    const timer = setTimeout(stop, 120000);
    signal.addEventListener("abort", stop, { once: true });
    const clear = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    };

    child.once("error", () => {
      clear();
      reject(new RepositoryError(`${cli} is unavailable. Check Settings.`));
    });

    child.once("close", (code) => {
      clear();

      if (signal.aborted) reject(signal.reason);
      else if (code === 0) resolve();
      else
        reject(
          new RepositoryError(
            "Clone failed. Check the URL, your CLI authentication, and your connection.",
            "url",
          ),
        );
    });
  });
}

export function withRepository(
  source: RepositorySource,
  save: (repository: RepositoryLocation) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const ensureActive = Effect.try({ try: () => signal.throwIfAborted(), catch: (cause) => cause });

  return runPromise(
    Effect.gen(function* () {
      yield* ensureActive;

      if (source.type === "local") {
        const repository = yield* attempt(() => inspectRepository(source.path));
        yield* ensureActive;
        yield* attempt(() => save(repository));

        return;
      }

      if (!isAbsolute(source.parentPath))
        return yield* Effect.fail(
          new RepositoryError("Choose an absolute parent folder.", "parentPath"),
        );

      if ([".", ".."].includes(source.directoryName) || source.directoryName.startsWith("-")) {
        return yield* Effect.fail(
          new RepositoryError("Choose a new folder name.", "directoryName"),
        );
      }

      const remote = parseUrl(source.url).pipe(
        Option.filter(
          (url) =>
            ["https:", "http:", "ssh:", "git:", "file:"].includes(url.protocol) &&
            !url.password &&
            !url.search &&
            !url.hash &&
            !(["http:", "https:"].includes(url.protocol) && url.username),
        ),
      );

      if (Option.isNone(remote)) {
        const scp =
          !source.url.includes("://") &&
          /^(?:[a-zA-Z0-9._-]+@)?[a-zA-Z0-9.-]+:[^:\s][^\s]*$/.test(source.url);

        if (
          !(source.provider === "git" && (isAbsolute(source.url) || scp)) ||
          source.url.startsWith("-")
        ) {
          return yield* Effect.fail(
            new RepositoryError(
              "Use a Git URL without a password or token; authentication stays with your CLI.",
              "url",
            ),
          );
        }
      }

      if (
        source.provider !== "git" &&
        !Option.exists(remote, (url) => url.protocol === "https:" && !url.search && !url.hash)
      ) {
        return yield* Effect.fail(
          new RepositoryError("Select a repository from your account or use Git URL mode.", "url"),
        );
      }

      const parent = yield* Effect.tryPromise({
        try: () => realpath(source.parentPath),
        catch: () =>
          new RepositoryError("The parent folder doesn't exist or isn't accessible.", "parentPath"),
      });

      yield* ensureActive;
      const destination = join(parent, source.directoryName);

      // Exclusive reservation: never clone into, or remove, an existing user directory.
      yield* Effect.tryPromise({
        try: () => mkdir(destination),
        catch: () =>
          new RepositoryError(
            "This folder already exists or can't be created. Choose another name.",
            "directoryName",
          ),
      });

      const reserved = yield* attempt(() => lstat(destination));
      const releaseReservation = Effect.gen(function* () {
        const current = yield* attempt(() => lstat(destination)).pipe(Effect.option);

        if (
          Option.exists(current, (stat) => stat.dev === reserved.dev && stat.ino === reserved.ino)
        )
          yield* attempt(() => rm(destination, { recursive: true }));
      });

      yield* Effect.gen(function* () {
        yield* attempt(() => cloneRepository(source, destination, signal));
        const repository = yield* attempt(() =>
          inspectRepository(destination, source.provider === "git" ? undefined : source.provider),
        );

        yield* ensureActive;
        yield* attempt(() => save(repository));
      }).pipe(Effect.tapErrorCause(() => releaseReservation));
    }),
  );
}
