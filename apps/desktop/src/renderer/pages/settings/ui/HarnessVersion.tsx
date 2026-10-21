import { IconArrowUpCircle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowUpCircle";
import { IconLoader } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconLoader";
import { harnessTool, type AgentHarnessId } from "@chef/domain";
import { Badge, badgeVariants } from "@chef/ui/components/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { toast } from "sonner";

import { userMessage } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import { isNewerRelease, releaseNumber, ToolStatusBadge } from "../lib/tools";

export function HarnessVersion({ harness, title }: { harness: AgentHarnessId; title: string }) {
  const id = harnessTool(harness);
  const tool = useEnvironmentStore((state) => state.tools?.find((entry) => entry.id === id));
  const updatingHarness = useEnvironmentStore((state) => state.updatingHarness);
  const updateHarness = useEnvironmentStore((state) => state.updateHarness);

  if (!tool) return null;
  if (tool.status !== "installed") return <ToolStatusBadge status={tool.status} />;

  const installed = releaseNumber(tool.version);
  const label = installed ? `v${installed}` : "Installed";
  const latest =
    installed && tool.latestVersion && isNewerRelease(tool.latestVersion, installed)
      ? tool.latestVersion
      : undefined;

  if (!latest)
    return (
      <Tooltip>
        <TooltipTrigger render={<Badge variant="secondary" />}>{label}</TooltipTrigger>
        <TooltipContent>{tool.latestVersion ? "Up to date" : tool.version}</TooltipContent>
      </Tooltip>
    );

  const updating = updatingHarness === id;
  const action = updating ? `Updating ${title}…` : `Update ${title} to v${latest}`;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={action}
            aria-busy={updating}
            disabled={updatingHarness !== undefined}
            className={`${badgeVariants()} cursor-pointer transition duration-150 ease-out hover:bg-primary/85 active:scale-97 disabled:cursor-default disabled:opacity-70 motion-reduce:transition-none`}
            onClick={async () => {
              try {
                await updateHarness(id);
                const updated = useEnvironmentStore
                  .getState()
                  .tools?.find((entry) => entry.id === id);

                toast.success(
                  `${title} updated to ${releaseNumber(updated?.version ?? null) ?? latest}.`,
                );
              } catch (failure) {
                toast.error(userMessage(failure));
              }
            }}
          />
        }
      >
        {updating ? (
          <IconLoader aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <IconArrowUpCircle aria-hidden="true" />
        )}
        {label}
      </TooltipTrigger>
      <TooltipContent>{action}</TooltipContent>
    </Tooltip>
  );
}
