import { spawn } from "node:child_process";
import { lstat, mkdir, realpath, rm } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import type { ForgeProvider, RepositoryLocation } from "@chef/domain";
import type { RepositorySource, RequestField } from "@chef/protocol";
import { execute, repositoryFromForge } from "./tools";

export class RepositoryError extends Error {
  constructor(message: string, readonly field?: RequestField) { super(message); }
}

function gitEnvironment(): NodeJS.ProcessEnv {
  return { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))), GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GCM_INTERACTIVE: "never" };
}

function remoteMetadata(remote: string | undefined): Pick<RepositoryLocation, "remoteUrl" | "provider" | "owner" | "avatarUrl"> {
  const none = { remoteUrl: null, provider: null, owner: null, avatarUrl: null };
  if (!remote) return none;
  try {
    const scp = /^(?:[^@/:]+@)?([^/:]+):(.+)$/.exec(remote);
    const url = new URL(scp && !remote.includes("://") ? `ssh://${scp[1]}/${scp[2]}` : remote);
    if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol)) return none;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    const provider = url.hostname === "github.com" ? "github" : url.hostname === "gitlab.com" ? "gitlab" : null;
    return { remoteUrl: url.href, provider, owner: provider ? url.pathname.split("/").filter(Boolean).slice(0, -1).join("/") || null : null, avatarUrl: null };
  } catch {
    return none;
  }
}

export async function inspectRepository(input: string, knownProvider?: ForgeProvider): Promise<RepositoryLocation> {
  if (!isAbsolute(input)) throw new RepositoryError("Indiquez le chemin absolu d’un dépôt Git local.", "path");
  const git = async (directory: string, ...args: string[]) => {
    const { stdout } = await execute("git", ["--no-optional-locks", "-C", directory, ...args], {
      env: gitEnvironment(), encoding: "utf8", timeout: 5000, maxBuffer: 1024 * 1024,
    });
    return stdout.replace(/\r?\n$/, "");
  };
  try {
    const directory = await realpath(input);
    if (await git(directory, "rev-parse", "--is-inside-work-tree") !== "true") {
      throw new RepositoryError("Choisissez un dépôt Git avec un répertoire de travail, pas ses métadonnées ni un dépôt nu.", "path");
    }
    const repositoryPath = await realpath(await git(directory, "rev-parse", "--show-toplevel"));
    const gitDirectory = await realpath(await git(directory, "rev-parse", "--path-format=absolute", "--git-common-dir"));
    const remote = await git(directory, "config", "--get", "remote.origin.url").catch(() => undefined);
    const repository: RepositoryLocation = { name: basename(repositoryPath), repositoryPath, gitDirectory, ...remoteMetadata(remote) };
    if (knownProvider && repository.remoteUrl) {
      const metadata = await repositoryFromForge(knownProvider, new URL(repository.remoteUrl)).catch(() => undefined);
      let avatarUrl: string | null = null;
      try {
        const avatar = new URL(metadata?.avatarUrl ?? "");
        if (avatar.protocol === "https:" && !avatar.username && !avatar.password) {
          avatar.search = ""; avatar.hash = ""; avatarUrl = avatar.href;
        }
      } catch { /* Use the forge icon when no safe avatar is available. */ }
      return { ...repository, provider: knownProvider, owner: metadata?.owner ?? repository.owner, avatarUrl };
    }
    return repository;
  } catch (error) {
    if (error instanceof RepositoryError) throw error;
    if (error instanceof Error && "code" in error && error.code === "ENOENT" && "syscall" in error && error.syscall === "spawn git") {
      throw new RepositoryError("Git est introuvable. Installez Git pour importer un projet.");
    }
    throw new RepositoryError("Ce chemin ne désigne pas un dépôt Git exploitable. Vérifiez le dossier et ses droits d’accès.", "path");
  }
}

async function cloneRepository(source: Extract<RepositorySource, { type: "clone" }>, destination: string, signal: AbortSignal): Promise<void> {
  const cli = source.provider === "github" ? "gh" : source.provider === "gitlab" ? "glab" : "git";
  const args = cli === "git" ? ["clone", "--", source.url, destination] : ["repo", "clone", source.url, destination];
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(cli, args, { env: gitEnvironment(), stdio: "ignore", detached: process.platform !== "win32" });
    const stop = () => {
      if (child.pid !== undefined) {
        try { process.kill(process.platform === "win32" ? child.pid : -child.pid, "SIGKILL"); } catch { /* The process may have just exited. */ }
      }
    };
    const timer = setTimeout(stop, 120000);
    signal.addEventListener("abort", stop, { once: true });
    const clear = () => { clearTimeout(timer); signal.removeEventListener("abort", stop); };
    child.once("error", () => { clear(); reject(new RepositoryError(`${cli} est indisponible. Consultez les Réglages.`)); });
    child.once("close", (code) => {
      clear();
      if (signal.aborted) reject(signal.reason);
      else if (code === 0) resolve();
      else reject(new RepositoryError("Le clonage a échoué. Vérifiez l’URL, l’authentification de votre CLI et votre connexion.", "url"));
    });
  });
}

export async function withRepository(source: RepositorySource, save: (repository: RepositoryLocation) => Promise<void>, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (source.type === "local") {
    const repository = await inspectRepository(source.path);
    signal.throwIfAborted();
    await save(repository);
    return;
  }
  if (!isAbsolute(source.parentPath)) throw new RepositoryError("Choisissez un dossier parent absolu.", "parentPath");
  if ([".", ".."].includes(source.directoryName) || source.directoryName.startsWith("-")) {
    throw new RepositoryError("Choisissez un nouveau nom de dossier.", "directoryName");
  }
  let remote: URL | undefined;
  try {
    remote = new URL(source.url);
    if (!["https:", "http:", "ssh:", "git:", "file:"].includes(remote.protocol) || remote.password || remote.search || remote.hash || (["http:", "https:"].includes(remote.protocol) && remote.username)) throw new Error();
  } catch {
    const scp = !source.url.includes("://") && /^(?:[a-zA-Z0-9._-]+@)?[a-zA-Z0-9.-]+:[^:\s][^\s]*$/.test(source.url);
    if (!(source.provider === "git" && (isAbsolute(source.url) || scp)) || source.url.startsWith("-")) {
      throw new RepositoryError("Utilisez une URL Git sans mot de passe ni jeton ; l’authentification reste gérée par votre CLI.", "url");
    }
  }
  if (source.provider !== "git" && (!remote || remote.protocol !== "https:" || remote.search || remote.hash)) {
    throw new RepositoryError("Sélectionnez un dépôt de votre compte ou utilisez le mode URL Git.", "url");
  }
  const parent = await realpath(source.parentPath).catch(() => { throw new RepositoryError("Le dossier parent n’existe pas ou n’est pas accessible.", "parentPath"); });
  signal.throwIfAborted();
  const destination = join(parent, source.directoryName);
  try {
    await mkdir(destination); // Exclusive reservation: never clone into, or remove, an existing user directory.
  } catch {
    throw new RepositoryError("Ce dossier existe déjà ou ne peut pas être créé. Choisissez un autre nom.", "directoryName");
  }
  const reserved = await lstat(destination);
  try {
    await cloneRepository(source, destination, signal);
    const repository = await inspectRepository(destination, source.provider === "git" ? undefined : source.provider);
    signal.throwIfAborted();
    await save(repository);
  } catch (error) {
    const current = await lstat(destination).catch(() => undefined);
    if (current?.dev === reserved.dev && current.ino === reserved.ino) await rm(destination, { recursive: true });
    throw error;
  }
}
