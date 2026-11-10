import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import {
  type InstalledSkill,
  type SkillCatalog,
  type SkillDocument,
  type SkillSource,
  type SkillsShSkill,
  skillContentLimit,
  SkillName,
} from "@chef/domain";
import { Option, Schema } from "effect";

import { hasErrorCode } from "./errors";
import { type LocatedSkill, locateSkillsIn } from "./prompt-context";
import { execute } from "./tools";

export class SkillError extends Error {
  constructor(
    message: string,
    readonly field?: "name" | "source",
  ) {
    super(message);
  }
}

export interface SkillLocation {
  directory: string;
  cliDirectory: string;
}

// SAFETY: the skills CLI installs its pi target into <cwd>/.agents/skills and records sources in <cwd>/skills-lock.json when run without --global, so running it from Chef's own folder keeps it out of ~/.agents and every repository.
export const skillLocation = (dataDirectory: string): SkillLocation => {
  const cliDirectory = join(dataDirectory, "skills");

  return { directory: join(cliDirectory, ".agents", "skills"), cliDirectory };
};

const maxSkillFileBytes = 1024 * 1024;

const SkillsLock = Schema.Struct({
  skills: Schema.Record(Schema.String, Schema.Unknown),
});

const decodeLock = Schema.decodeUnknownOption(Schema.fromJsonString(SkillsLock));
const decodeLockEntry = Schema.decodeUnknownOption(Schema.Struct({ source: Schema.String }));

async function readLock(location: SkillLocation): Promise<Map<string, string>> {
  const text = await readFile(join(location.cliDirectory, "skills-lock.json"), "utf8").catch(
    (cause: unknown) => {
      if (hasErrorCode(cause, "ENOENT") || hasErrorCode(cause, "ENOTDIR")) return "";
      throw cause;
    },
  );

  const origins = new Map<string, string>();

  for (const [name, entry] of Object.entries(
    decodeLock(text).pipe(Option.getOrElse(() => ({ skills: {} }))).skills,
  ))
    Option.map(decodeLockEntry(entry), ({ source }) => origins.set(name, source));

  return origins;
}

const sourceOf = (skill: LocatedSkill, lock: Map<string, string>): SkillSource => {
  const origin = lock.get(basename(skill.directory)) ?? lock.get(skill.name);

  return origin === undefined ? { type: "local" } : { type: "skills.sh", origin };
};

async function installedSkills(location: SkillLocation): Promise<InstalledSkill[]> {
  const [skills, lock] = await Promise.all([
    locateSkillsIn(location.directory),
    readLock(location),
  ]);

  return skills
    .map((skill) => ({ ...skill, source: sourceOf(skill, lock) }))
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}

function skillsCliStatus(): Promise<SkillCatalog["skillsCli"]> {
  return execute("npx", ["--version"], {
    timeout: 5000,
    maxBuffer: 64 * 1024,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  }).then(
    () => "available",
    () => "missing",
  );
}

export async function skillCatalog(location: SkillLocation): Promise<SkillCatalog> {
  const [skills, skillsCli] = await Promise.all([installedSkills(location), skillsCliStatus()]);

  return { directory: location.directory, skills, skillsCli };
}

async function findSkill(location: SkillLocation, name: string): Promise<InstalledSkill> {
  const skill = (await installedSkills(location)).find((item) => item.name === name);

  if (!skill) throw new SkillError(`The skill “${name}” no longer exists.`);

  return skill;
}

export async function findLocalSkill(
  location: SkillLocation,
  name: string,
): Promise<InstalledSkill> {
  const skill = await findSkill(location, name);

  if (skill.source.type !== "local")
    throw new SkillError(
      `“${name}” was installed from skills.sh. Update or remove it from skills.sh instead.`,
    );

  return skill;
}

function splitSkillFile(text: string): { fields: string[]; body: string } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);

  if (lines[0]?.trimEnd() !== "---") return { fields: [], body: text };

  const end = lines.findIndex(
    (line, index) => index > 0 && (line.trimEnd() === "---" || line.trimEnd() === "..."),
  );

  if (end === -1) return { fields: [], body: text };

  const fields: string[] = [];
  let skipping = false;

  for (const line of lines.slice(1, end)) {
    if (/^(?:name|description):(?:[ \t]|$)/.test(line)) skipping = true;
    else if (!/^(?:[ \t]|$)/.test(line)) skipping = false;

    if (!skipping) fields.push(line);
  }

  return { fields, body: lines.slice(end + 1).join("\n") };
}

const plainScalar = /^[A-Za-z][^\n:#"'`{}[\],&*!|>%@]*$/;
const reservedScalar = /^(?:true|false|yes|no|on|off|null|y|n|~)$/i;

const yamlScalar = (value: string) =>
  plainScalar.test(value) && value.trim() === value && !reservedScalar.test(value)
    ? value
    : JSON.stringify(value);

function skillFile(
  input: { name: string; description: string; content: string },
  fields: readonly string[] = [],
): string {
  const body = input.content.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();

  return [
    "---",
    `name: ${input.name}`,
    `description: ${yamlScalar(input.description.trim())}`,
    ...fields,
    "---",
    ...(body.length > 0 ? [body] : []),
    "",
  ].join("\n");
}

async function readSkillFile(directory: string): Promise<string> {
  const path = join(directory, "SKILL.md");

  if ((await stat(path)).size > maxSkillFileBytes)
    throw new SkillError("This skill is too large to edit in Chef.");

  return readFile(path, "utf8");
}

export async function readSkillDocument(
  location: SkillLocation,
  name: string,
): Promise<SkillDocument> {
  const skill = await findSkill(location, name);
  const { body } = splitSkillFile(await readSkillFile(skill.directory));
  const content = body.replace(/^(?:[ \t]*\r?\n)+/, "");

  if (content.length > skillContentLimit)
    throw new SkillError("This skill is too large to edit in Chef.");

  return { name: skill.name, description: skill.description, content };
}

export async function createSkill(
  location: SkillLocation,
  input: { name: string; description: string; content: string },
): Promise<void> {
  if ((await installedSkills(location)).some((skill) => skill.name === input.name))
    throw new SkillError(`A skill named “${input.name}” already exists here.`, "name");

  const directory = join(location.directory, input.name);

  await mkdir(location.directory, { recursive: true });
  await mkdir(directory).catch((cause: unknown) => {
    if (hasErrorCode(cause, "EEXIST"))
      throw new SkillError(`A folder named “${input.name}” already exists here.`, "name");

    throw cause;
  });

  await writeFile(join(directory, "SKILL.md"), skillFile(input), { flag: "wx" });
}

export async function updateSkill(
  location: SkillLocation,
  input: { name: string; description: string; content: string },
): Promise<void> {
  const skill = await findLocalSkill(location, input.name);
  const { fields } = splitSkillFile(await readSkillFile(skill.directory));

  await writeFile(join(skill.directory, "SKILL.md"), skillFile(input, fields));
}

export async function deleteSkill(location: SkillLocation, name: string): Promise<void> {
  const skill = await findLocalSkill(location, name);

  await rm(skill.directory, { recursive: true });
}

const terminalEscape = new RegExp(String.raw`\u001b\[[0-9;?]*[A-Za-z]`, "g");

const cliNoise = /^(?:Tip:|Canceled$|Cancelled$|Done!?$|Installation failed$)/;

const CliFailure = Schema.Struct({ stdout: Schema.String, stderr: Schema.String });
const cliFailure = Schema.decodeUnknownOption(CliFailure);
const timedOut = Schema.is(Schema.Struct({ killed: Schema.Literal(true) }));

function cliReason(cause: unknown): string {
  return Option.match(cliFailure(cause), {
    onNone: () => "",
    onSome: ({ stdout, stderr }) =>
      `${stdout}\n${stderr}`
        .replace(terminalEscape, "")
        .split("\n")
        .map((line) => (line.split("\r").at(-1) ?? "").replace(/^[\s│┌└◇◆●■▲✗✓-]+/u, ""))
        .filter((line) => /[A-Za-z]/.test(line) && !cliNoise.test(line))
        .slice(-6)
        .join("\n")
        .slice(-1200),
  });
}

let cliQueue: Promise<unknown> = Promise.resolve();

async function runSkillsCli(
  location: SkillLocation,
  args: readonly string[],
  action: string,
  signal: AbortSignal,
): Promise<void> {
  await mkdir(location.cliDirectory, { recursive: true, mode: 0o700 });

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CI: "1",
    NO_COLOR: "1",
    FORCE_COLOR: "0",
    DISABLE_TELEMETRY: "1",
    DO_NOT_TRACK: "1",
    GIT_TERMINAL_PROMPT: "0",
    npm_config_yes: "true",
    npm_config_update_notifier: "false",
  };

  const run = cliQueue.then(() =>
    execute("npx", ["--yes", "skills@1", ...args], {
      cwd: location.cliDirectory,
      timeout: 170_000,
      maxBuffer: 4 * 1024 * 1024,
      encoding: "utf8",
      signal,
      env,
    }),
  );

  cliQueue = run.catch(() => undefined);

  await run.catch((cause: unknown) => {
    if (hasErrorCode(cause, "ENOENT"))
      throw new SkillError("npx isn't available. Install Node.js to manage skills.sh skills.");

    if (signal.aborted) throw new SkillError("The local service is shutting down.");
    if (timedOut(cause)) throw new SkillError(`Couldn't ${action}: skills.sh took too long.`);

    const reason = cliReason(cause);

    throw new SkillError(`Couldn't ${action}.${reason ? `\n${reason}` : ""}`);
  });
}

export function installSkills(
  location: SkillLocation,
  source: string,
  signal: AbortSignal,
): Promise<void> {
  return runSkillsCli(
    location,
    ["add", source, "--agent", "pi", "--yes"],
    `install skills from ${source}`,
    signal,
  ).catch((cause: unknown) => {
    throw cause instanceof SkillError ? new SkillError(cause.message, "source") : cause;
  });
}

async function skillsShNames(location: SkillLocation, names: readonly string[]) {
  const skills = await installedSkills(location);

  return names.map((name) => {
    const skill = skills.find((item) => item.name === name);

    if (!skill) throw new SkillError(`The skill “${name}” no longer exists.`);
    if (skill.source.type !== "skills.sh")
      throw new SkillError(`“${name}” is a local skill and has no skills.sh source.`);

    return basename(skill.directory);
  });
}

export async function updateSkills(
  location: SkillLocation,
  names: readonly string[],
  signal: AbortSignal,
): Promise<void> {
  const folders = await skillsShNames(location, names);

  await runSkillsCli(
    location,
    ["update", ...folders, "--project", "--yes"],
    names.length === 1 ? `update ${names[0]}` : "update skills",
    signal,
  );
}

const skillsShResultLimit = 200;

const SkillsShSearch = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      source: Schema.String,
      skillId: Schema.String,
      name: Schema.String,
      installs: Schema.optional(Schema.Number),
    }),
  ),
});

const decodeSearch = Schema.decodeUnknownOption(SkillsShSearch);

// SAFETY: only owner/repo sources and plain skill ids reach the skills CLI as owner/repo@skill, so a search result can't smuggle a flag, a URL or a path into the install.
const repositorySource = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+$/;
const isSkillId = Schema.is(SkillName);

export const skillsShUrl = (environment: NodeJS.ProcessEnv = process.env) =>
  environment.CHEF_SKILLS_SH_URL || "https://skills.sh";

// SAFETY: skills.sh's documented API needs a Vercel OIDC token that a desktop app can't get; this is the public, unauthenticated search the skills CLI itself uses for `skills find`.
export async function searchSkillsSh(
  baseUrl: string,
  query: string,
  signal: AbortSignal,
): Promise<SkillsShSkill[]> {
  const url = new URL("/api/search", baseUrl);

  url.searchParams.set("q", query.trim());
  url.searchParams.set("limit", String(skillsShResultLimit));

  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    headers: { accept: "application/json" },
  }).catch(() => {
    if (signal.aborted) throw new SkillError("The local service is shutting down.");

    throw new SkillError("Couldn't reach skills.sh. Check your connection and try again.");
  });

  if (response.status === 429)
    throw new SkillError("skills.sh is rate limiting searches. Wait a moment and try again.");

  if (!response.ok)
    throw new SkillError(`skills.sh couldn't search right now (${response.status}).`);

  const body: unknown = await response.json().catch(() => null);
  const decoded = decodeSearch(body);

  if (Option.isNone(decoded)) throw new SkillError("skills.sh sent an unexpected answer.");

  const seen = new Set<string>();

  return decoded.value.skills.flatMap((skill) => {
    const id = `${skill.source}/${skill.skillId}`;

    if (!repositorySource.test(skill.source) || !isSkillId(skill.skillId) || seen.has(id))
      return [];

    seen.add(id);

    return [
      {
        id,
        source: skill.source,
        skillId: skill.skillId,
        name: skill.name.trim() || skill.skillId,
        installs: Math.max(0, Math.floor(skill.installs ?? 0)),
      },
    ];
  });
}

export async function removeSkill(
  location: SkillLocation,
  name: string,
  signal: AbortSignal,
): Promise<void> {
  const [folder] = await skillsShNames(location, [name]);

  await runSkillsCli(
    location,
    ["remove", folder!, "--agent", "pi", "--yes"],
    `remove ${name}`,
    signal,
  );
}
