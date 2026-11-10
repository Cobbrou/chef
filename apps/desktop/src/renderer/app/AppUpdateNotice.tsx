import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { desktop, useBusyMissionIds } from "../shared/api";
import { plural } from "../shared/lib/plural";
import { useAppUpdate } from "../shared/model";

const id = "app-update";

export function AppUpdateNotice() {
  const update = useAppUpdate();
  const running = useBusyMissionIds().size;
  const dismissed = useRef<string | null>(null);

  useEffect(() => {
    if (!update) return;

    if (update.status === "downloading") {
      toast.loading(`Downloading Chef ${update.version}`, {
        id,
        description: `${update.percent}%`,
        duration: Infinity,
        action: undefined,
      });

      return;
    }

    if (update.status !== "available" && update.status !== "ready") {
      toast.dismiss(id);

      return;
    }

    const step = `${update.status} ${update.version}`;

    if (dismissed.current === step && !update.error) return;

    // SAFETY: Sonner keeps the previous toast's fields when one is replaced under the same id, so every step states them all.
    const options = {
      id,
      duration: Infinity,
      closeButton: true,
      description: undefined,
      onDismiss: () => {
        dismissed.current = step;
      },
    };

    // SAFETY: Sonner closes a toast when its action is clicked; this one stays to show the download, then the restart.
    const apply = (event: { preventDefault(): void }) => {
      event.preventDefault();
      desktop.applyAppUpdate();
    };

    if (update.error)
      toast.error(update.error, { ...options, action: { label: "Try again", onClick: apply } });
    else if (update.status === "ready")
      toast.success(`Chef ${update.version} is ready`, {
        ...options,
        description:
          running > 0
            ? `Restarting stops ${plural(running, "running mission")}.`
            : "Restart Chef to finish updating.",
        action: { label: "Restart", onClick: apply },
      });
    else
      toast(`Chef ${update.version} is available`, {
        ...options,
        description: `You're on Chef ${update.currentVersion}.`,
        action: update.manual
          ? { label: "Download", onClick: () => desktop.applyAppUpdate() }
          : { label: "Update", onClick: apply },
      });
  }, [update, running]);

  return null;
}
