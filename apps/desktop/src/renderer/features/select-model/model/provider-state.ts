import type { AgentHarnessId } from "@chef/domain";

import type { AgentAccountStatusLoad } from "../../../shared/model";

const harnessNames: Readonly<Record<AgentHarnessId, string>> = {
  pi: "Pi",
};

export function harnessName(harnessId: AgentHarnessId) {
  return harnessNames[harnessId];
}

// SAFETY: a re-check keeps the last known status, and the selected account stays selectable until its first check answers, so a background refresh never takes the current account away mid-choice.
export function providerState(
  load: AgentAccountStatusLoad | undefined,
  selected: boolean,
): { status?: string; disabled: boolean } {
  if (load?.loading && load.status) return providerState({ ...load, loading: false }, selected);
  if (!load || load.loading) return { status: "Checking", disabled: !selected };
  if (load.error) return { status: "Status unavailable", disabled: true };
  const status = load.status;

  if (!status?.available) return { status: "Unavailable", disabled: true };
  if (status.authentication === "required") return { status: "Sign-in required", disabled: false };

  if (status.authentication === "unknown")
    return { status: "Connection unverified", disabled: false };

  if (status.authKind === "api-key") return { status: "API billing", disabled: false };
  if (status.authKind === "other") return { disabled: false };

  return { status: "Billing unverified", disabled: false };
}
