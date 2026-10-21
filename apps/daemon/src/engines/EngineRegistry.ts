import type { HarnessId } from "@chef/domain";
import { Effect } from "effect";

import { ompDriver, opencodeAcpDriver } from "./acp/AcpDriver";
import { customAcpDriver } from "./acp/CustomAcpAgent";
import { claudeCodeDriver } from "./claude/ClaudeCodeDriver";
import { codexDriver } from "./codex/CodexDriver";
import { EngineUnavailable, type EngineDriver, type EngineKind } from "./Engine";
import { harnessName } from "./EngineDetect";
import { openCodeDriver } from "./opencode/OpenCodeDriver";
import { piDriver } from "./pi/PiDriver";

const engines: Readonly<Record<HarnessId, EngineKind | null>> = {
  claude: "claude-code",
  codex: "codex",
  opencode: "opencode",
  amp: null,
  pi: "pi",
  omp: "omp",
  "opencode-acp": "opencode-acp",
  "custom-acp": "custom-acp",
};

const drivers: Readonly<Record<EngineKind, EngineDriver>> = {
  "claude-code": claudeCodeDriver,
  codex: codexDriver,
  opencode: openCodeDriver,
  pi: piDriver,
  omp: ompDriver,
  "opencode-acp": opencodeAcpDriver,
  "custom-acp": customAcpDriver,
};

const driverOf = (harnessId: HarnessId): EngineDriver | null => {
  // SAFETY: only own keys; an inherited key like `constructor` must not resolve to a driver.
  const kind = Object.hasOwn(engines, harnessId) ? engines[harnessId] : null;

  return kind ? drivers[kind] : null;
};

export const EngineRegistry = {
  driver: (kind: EngineKind): EngineDriver => drivers[kind],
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
  stopAll: Effect.forEach(Object.values(drivers), (driver) => driver.stop ?? Effect.void, {
    discard: true,
  }),

  displayName: (harnessId: HarnessId): string =>
    driverOf(harnessId)?.displayName ?? harnessName(harnessId),
};
