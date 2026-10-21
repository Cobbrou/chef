import type { Effect } from "effect";

import type { EngineError, GenerateInput, GenerateResult } from "../Engine";
import { generateInSession } from "../EngineGenerate";
import { openCodexSession } from "./CodexSession";

export const generateWithCodex = (
  input: GenerateInput,
): Effect.Effect<GenerateResult, EngineError> =>
  generateInSession(input, (session) => openCodexSession(session, { ephemeral: true }));
