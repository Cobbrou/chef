import type { Mission } from "@chef/domain";
import { useState } from "react";
import { toast } from "sonner";

import { desktop, userMessage } from "../../../shared/api";

export function useUnarchiveMission(mission: Mission) {
  const [pending, setPending] = useState(false);

  async function unarchive() {
    if (pending) return;
    setPending(true);

    try {
      await desktop.request({
        type: "set-mission-archived",
        missionId: mission.id,
        archived: false,
      });

      toast.success("Mission unarchived");
    } catch (failure) {
      toast.error(userMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return { unarchive, pending };
}
