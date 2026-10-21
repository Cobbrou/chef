import type { HarnessId } from "@chef/domain";
import { Effect } from "effect";

import { claudeCodeDriver } from "./claude/ClaudeCodeDriver";
import { codexDriver } from "./codex/CodexDriver";
import { EngineUnavailable, type EngineDriver, type EngineKind } from "./Engine";
import { harnessName } from "./EngineDetect";

const engines: Readonly<Record<HarnessId, EngineKind | null>> = {
  claude: "claude-code",
  codex: "codex",
  opencode: null,
  amp: null,
  pi: null,
  omp: null,
  "opencode-acp": null,
};

const drivers: Readonly<Record<EngineKind, EngineDriver>> = {
  "claude-code": claudeCodeDriver,
  codex: codexDriver,
};

const driverOf = (harnessId: HarnessId): EngineDriver | null => {
  // SAFETY: only own keys; an inherited key like `constructor` must not resolve to a driver.
  const kind = Object.hasOwn(engines, harnessId) ? engines[harnessId] : null;

  return kind ? drivers[kind] : null;
};

export const EngineRegistry = {
  get: (harnessId: HarnessId): Effect.Effect<EngineDriver, EngineUnavailable> => {
    const driver = driverOf(harnessId);

    return driver
      ? Effect.succeed(driver)
      : Effect.fail(
          new EngineUnavailable({
            message: `This Chef build has no conversation adapter for ${harnessId}.`,
          }),
        );
  },

  find: driverOf,

  displayName: (harnessId: HarnessId): string =>
    driverOf(harnessId)?.displayName ?? harnessName(harnessId),
};
