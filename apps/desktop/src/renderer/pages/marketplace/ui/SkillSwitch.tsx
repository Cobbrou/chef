import type { InstalledSkill } from "@chef/domain";
import { Switch } from "@chef/ui/components/switch";
import { toast } from "sonner";

import { userMessage } from "../../../shared/api";
import { useMarketplaceStore } from "../model/store";

export function SkillSwitch({ skill }: { skill: InstalledSkill }) {
  const busy = useMarketplaceStore((state) => state.running.has("skills:toggle"));

  function toggle(enabled: boolean) {
    const store = useMarketplaceStore.getState();

    store
      .track("skills:toggle", async () => {
        await store.changeSkills({
          type: "set-skill-enabled",
          directory: skill.directory,
          enabled,
        });
      })
      .catch((cause: unknown) => toast.error(userMessage(cause)));
  }

  return (
    <Switch
      aria-label={`Enable ${skill.name}`}
      checked={skill.enabled}
      disabled={busy}
      onCheckedChange={toggle}
    />
  );
}
