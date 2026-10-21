import type { Effect } from "effect";

import type { EngineError, GenerateInput, GenerateResult } from "../Engine";
import { generateInSession } from "../EngineGenerate";
import { openClaudeSession } from "./ClaudeSession";

export const generateWithClaude = (
  input: GenerateInput,
): Effect.Effect<GenerateResult, EngineError> => generateInSession(input, openClaudeSession);
