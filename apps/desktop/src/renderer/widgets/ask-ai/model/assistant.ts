import type { EffortLevel } from "@chef/domain";

import { engineSupports, type EngineAccount } from "../../../shared/lib/engine-capabilities";

export type AssistantChoice = {
  agentAccountId: string;
  model: string | null;
  effort: EffortLevel | null;
};

export function assistsWithAi(account: EngineAccount) {
  return engineSupports(account, "tools.structuredOutput");
}
