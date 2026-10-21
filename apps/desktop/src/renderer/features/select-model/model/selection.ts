import type { AgentAccount, AgentHarnessId, EffortLevel } from "@chef/domain";

import { providerDefault, visibleModels, type VisibleModel } from "../../../entities/agent-model";
import { useDesktopState } from "../../../shared/api";
import { engineSupports, type EngineAccount } from "../../../shared/lib/engine-capabilities";
import { useEnvironmentStore, type AgentAccountStatusLoad } from "../../../shared/model";

export interface ModelTraits {
  effort: EffortLevel | null;
  fastMode: boolean;
}

export interface ModelChoice {
  agentAccountId: string;
  model: string | null;
}

export function supportedTraits(model: VisibleModel | undefined, traits: ModelTraits): ModelTraits {
  return {
    effort:
      traits.effort !== null && model?.effortLevels.includes(traits.effort) ? traits.effort : null,
    fastMode: traits.fastMode && model?.fastMode === true,
  };
}

function withEngineOptions(account: EngineAccount | undefined, model: VisibleModel): VisibleModel {
  return {
    ...model,
    effortLevels: engineSupports(account, "options.effort") ? model.effortLevels : [],
    fastMode: model.fastMode && engineSupports(account, "options.fastMode"),
  };
}

const harnessNames: Readonly<Record<AgentHarnessId, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  pi: "Pi",
  omp: "OMP",
  "opencode-acp": "OpenCode (ACP)",
  "custom-acp": "Custom ACP",
};

export function harnessName(account: AgentAccount) {
  return harnessNames[account.harnessId];
}

export function providerState(
  account: AgentAccount,
  load: AgentAccountStatusLoad | undefined,
  checked: boolean,
): { status?: string; disabled: boolean } {
  if (!account.enabled) return { status: "Disabled in Chef", disabled: true };
  if (!checked) return { disabled: false };
  if (!load || load.loading) return { status: "Checking", disabled: true };
  if (load.error) return { status: "Status unavailable", disabled: true };
  const status = load.status;

  if (!status?.available) return { status: "Unavailable", disabled: true };
  if (status.authentication === "required") return { status: "Sign-in required", disabled: false };
  if (status.authKind === "api-key") return { status: "API billing", disabled: false };
  if (status.authKind === "subscription") return { disabled: false };

  return { status: "Billing unverified", disabled: false };
}

export function useAccountModels(agentAccountId: string | null) {
  const { view } = useDesktopState();
  const { accountModels } = useEnvironmentStore();
  const load = agentAccountId ? accountModels[agentAccountId] : undefined;
  const settings =
    view.status === "ready" && agentAccountId
      ? view.snapshot.agentAccountSettings.find((item) => item.agentAccountId === agentAccountId)
      : undefined;

  const account =
    view.status === "ready" && agentAccountId
      ? view.snapshot.agentAccounts.find((item) => item.id === agentAccountId)
      : undefined;

  const all = agentAccountId
    ? visibleModels(load?.models, settings?.models ?? []).map((model) =>
        withEngineOptions(account, model),
      )
    : [];

  return {
    all,
    loaded: load?.models !== undefined && !load.loading,
    default: providerDefault(load?.models, settings, all),
  };
}
