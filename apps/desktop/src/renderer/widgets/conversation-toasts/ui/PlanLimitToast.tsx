import type { PlanLimit } from "@chef/client-runtime/plan-limit";
import { ComposerToast } from "@chef/ui/components/composer";
import { IconWarning } from "@pixilui/icons/react/warning";
import type { ReactNode } from "react";

export function PlanLimitToast({ limit, action }: { limit: PlanLimit; action: ReactNode }) {
  return <ComposerToast icon={<IconWarning />} title={limit.text} action={action} />;
}
