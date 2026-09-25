import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

export class RepositoryError extends Error {}

export async function inspectRepository(input: string): Promise<{
  name: string;
  repositoryPath: string;
  gitDirectory: string;
}> {
  if (!isAbsolute(input)) throw new RepositoryError("Indiquez le chemin absolu d’un dépôt Git local.");
  // A desktop launched from another checkout must not inherit Git's repository overrides.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  const git = async (directory: string, ...args: string[]) => {
    const { stdout } = await execute("git", ["--no-optional-locks", "-C", directory, ...args], {
      env, encoding: "utf8", timeout: 5000, maxBuffer: 1024 * 1024,
    });
    return stdout.replace(/\r?\n$/, "");
  };
  try {
    const directory = await realpath(input);
    if (await git(directory, "rev-parse", "--is-inside-work-tree") !== "true") {
      throw new RepositoryError("Choisissez un dépôt Git avec un répertoire de travail, pas ses métadonnées ni un dépôt nu.");
    }
    const repositoryPath = await realpath(await git(directory, "rev-parse", "--show-toplevel"));
    const gitDirectory = await realpath(await git(directory, "rev-parse", "--path-format=absolute", "--git-common-dir"));
    return { name: basename(repositoryPath), repositoryPath, gitDirectory };
  } catch (error) {
    if (error instanceof RepositoryError) throw error;
    if (error instanceof Error && "code" in error && error.code === "ENOENT" && "syscall" in error && error.syscall === "spawn git") {
      throw new RepositoryError("Git est introuvable. Installez Git pour importer un projet.");
    }
    throw new RepositoryError("Ce chemin ne désigne pas un dépôt Git exploitable. Vérifiez le dossier et ses droits d’accès.");
  }
}
