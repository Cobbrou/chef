/// <reference types="bun-types" />

import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { BotSkills } from "@chef/domain";
import {
  fauxAssistantMessage,
  fauxProvider,
  getSystemMessageText,
  type FauxResponseStep,
  type Message,
} from "@earendil-works/pi-ai";
import { Effect, Exit, Option, Stream } from "effect";

import type { PiCredentialDatabase } from "../src/engines/pi/credential-store";
import { PiRuntime } from "../src/engines/pi/runtime";
import { openPiSession } from "../src/engines/pi/session";
import { attempt, runPromise } from "../src/shared/errors";
import { SecretStore } from "../src/shared/secrets";
import { skillLocation } from "../src/skills/catalog";
import { createSkill } from "../src/skills/documents";

// SAFETY: the faux provider needs no credentials, so sessions never read or write this store.
const noCredentials: PiCredentialDatabase = {
  piCredential: async () => null,
  piCredentialTypes: async () => [],
  savePiCredential: async () => false,
  deletePiCredential: async () => undefined,
};

const decoy = (name: string) =>
  `---\nname: ${name}\ndescription: ${name.toUpperCase()}-SKILL\n---\nDo not load ${name}.\n`;

const withEnvironment = (
  changes: Readonly<Record<string, string>>,
  use: () => Promise<Exit.Exit<void, unknown>>,
) =>
  runPromise(
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const saved = Object.keys(changes).map((key) => [key, process.env[key]] as const);

        Object.assign(process.env, changes);

        return saved;
      }),
      () => attempt(use),
      (saved) =>
        Effect.sync(() => {
          for (const [key, value] of saved)
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }),
    ),
  );

test("a Pi session loads Chef's, the project's and the user's skills, minus the ones turned off, and nothing from .pi", () =>
  runPromise(
    Effect.acquireUseRelease(
      attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-pi-skills-")))),
      (directory) =>
        attempt(async () => {
          const repository = path.join(directory, "workspace");
          const cwd = path.join(repository, "src");
          const home = path.join(directory, "home");
          const dataDirectory = path.join(directory, "data");
          const location = skillLocation(dataDirectory);

          await mkdir(path.join(repository, ".git"), { recursive: true });
          await mkdir(cwd, { recursive: true });
          await mkdir(dataDirectory, { mode: 0o700 });

          await createSkill(location, {
            name: "larder",
            description: "Restock the larder before service",
            content: "Count every jar.",
          });

          const write = async (skills: string, name: string) => {
            await mkdir(path.join(skills, name), { recursive: true });
            await writeFile(path.join(skills, name, "SKILL.md"), decoy(name));
          };

          const loaded = {
            "workspace-agents": path.join(repository, ".agents", "skills"),
            "workspace-claude": path.join(repository, ".claude", "skills"),
            "nested-agents": path.join(cwd, ".agents", "skills"),
            "home-agents": path.join(home, ".agents", "skills"),
            "home-claude": path.join(home, ".claude", "skills"),
            "home-pi": path.join(home, ".pi", "agent", "skills"),
          };

          const ignored = {
            "workspace-pi": path.join(repository, ".pi", "skills"),
            "above-repository": path.join(directory, ".agents", "skills"),
            "chef-agent": path.join(dataDirectory, "pi", "agent", "skills"),
            "turned-off": path.join(home, ".agents", "skills"),
          };

          for (const [name, skills] of [...Object.entries(loaded), ...Object.entries(ignored)])
            await write(skills, name);

          const faux = fauxProvider({ provider: "faux", models: [{ id: "m1", name: "Faux" }] });
          const seen: Message[][] = [];
          const answer: FauxResponseStep = (context) => {
            seen.push(structuredClone(context.messages));

            return fauxAssistantMessage("Ready.");
          };

          faux.setResponses([answer]);

          const runtime = new PiRuntime({
            dataDirectory,
            database: noCredentials,
            secrets: new SecretStore({
              directory: dataDirectory,
              backend: "file",
              hasSealedSecrets: async () => false,
            }),
            nativeProviders: [faux.provider],
            skills: {
              home,
              states: async () =>
                new Map([[path.join(home, ".agents", "skills", "turned-off"), false]]),
            },
          });

          const exit = await withEnvironment(
            { HOME: home, PI_CODING_AGENT_DIR: path.join(home, ".pi", "agent") },
            () =>
              runPromise(
                Effect.scoped(
                  Effect.gen(function* () {
                    const session = yield* openPiSession({
                      pi: runtime.account("5b0d3c1e-8f7a-4e2b-9c6d-1a2b3c4d5e6f"),
                      environment: process.env,
                      workspace: { cwd },
                      options: { model: "faux/m1", effort: null },
                      resume: Option.none(),
                    });

                    yield* session.startTurn({ prompt: "Get ready." });

                    return yield* session.events.pipe(Stream.runDrain, Effect.exit);
                  }),
                ),
              ),
          );

          expect(Exit.isSuccess(exit)).toBe(true);

          const system = (seen[0] ?? [])
            .flatMap((message) =>
              message.role === "system" ? [getSystemMessageText(message)] : [],
            )
            .join("\n");

          expect(system).toContain(
            [
              "  <skill>",
              "    <name>larder</name>",
              "    <description>Restock the larder before service</description>",
              `    <location>${path.join(location.directory, "larder", "SKILL.md")}</location>`,
              "  </skill>",
            ].join("\n"),
          );

          for (const [name, skills] of Object.entries(loaded))
            expect(system).toContain(`<location>${path.join(skills, name, "SKILL.md")}</location>`);

          for (const name of Object.keys(ignored))
            expect(system).not.toContain(`${name.toUpperCase()}-SKILL`);

          const order = [
            "manage-agents",
            "nested-agents",
            "workspace-agents",
            "larder",
            "home-agents",
          ];

          expect(order.map((name) => system.indexOf(`<name>${name}</name>`))).toEqual(
            order.map((name) => system.indexOf(`<name>${name}</name>`)).toSorted((a, b) => a - b),
          );
        }),
      (directory) =>
        attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  ));

test("a session loads only the skills its scope allows, built-in and project skills included", () =>
  runPromise(
    Effect.acquireUseRelease(
      attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-pi-skill-scope-")))),
      (directory) =>
        attempt(async () => {
          const cwd = path.join(directory, "workspace");
          const dataDirectory = path.join(directory, "data");
          const location = skillLocation(dataDirectory);

          await mkdir(path.join(cwd, ".agents", "skills", "pantry"), { recursive: true });
          await writeFile(
            path.join(cwd, ".agents", "skills", "pantry", "SKILL.md"),
            decoy("pantry"),
          );

          await mkdir(dataDirectory, { mode: 0o700 });

          for (const name of ["larder", "plating"])
            await createSkill(location, {
              name,
              description: `${name.toUpperCase()}-SKILL`,
              content: "Follow the recipe.",
            });

          const faux = fauxProvider({ provider: "faux", models: [{ id: "m1", name: "Faux" }] });
          const systems: string[] = [];
          const answer: FauxResponseStep = (context) => {
            systems.push(
              context.messages
                .flatMap((message) =>
                  message.role === "system" ? [getSystemMessageText(message)] : [],
                )
                .join("\n"),
            );

            return fauxAssistantMessage("Ready.");
          };

          const runtime = new PiRuntime({
            dataDirectory,
            database: noCredentials,
            secrets: new SecretStore({
              directory: dataDirectory,
              backend: "file",
              hasSealedSecrets: async () => false,
            }),
            nativeProviders: [faux.provider],
          });

          const scopes: ReadonlyArray<BotSkills | undefined> = [
            undefined,
            { type: "all" },
            { type: "none" },
            { type: "selected", names: ["plating", "pantry", "gone"] },
            { type: "selected", names: ["manage-agents"] },
          ];

          faux.setResponses(scopes.map(() => answer));

          for (const skills of scopes) {
            const exit = await runPromise(
              Effect.scoped(
                Effect.gen(function* () {
                  const session = yield* openPiSession({
                    pi: runtime.account("5b0d3c1e-8f7a-4e2b-9c6d-1a2b3c4d5e6f"),
                    environment: process.env,
                    workspace: { cwd },
                    options: { model: "faux/m1", effort: null },
                    resume: Option.none(),
                    skills,
                  });

                  yield* session.startTurn({ prompt: "Get ready." });

                  return yield* session.events.pipe(Stream.runDrain, Effect.exit);
                }),
              ),
            );

            expect(Exit.isSuccess(exit)).toBe(true);
          }

          const loaded = systems.map((system) =>
            ["manage-agents", "PANTRY-SKILL", "LARDER-SKILL", "PLATING-SKILL"].filter((marker) =>
              system.includes(marker),
            ),
          );

          expect(loaded).toEqual([
            ["manage-agents", "PANTRY-SKILL", "LARDER-SKILL", "PLATING-SKILL"],
            ["manage-agents", "PANTRY-SKILL", "LARDER-SKILL", "PLATING-SKILL"],
            [],
            ["PANTRY-SKILL", "PLATING-SKILL"],
            ["manage-agents"],
          ]);

          expect(systems[0]).toContain(
            path.join(location.builtinDirectory, "manage-agents", "SKILL.md"),
          );
        }),
      (directory) =>
        attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  ));
