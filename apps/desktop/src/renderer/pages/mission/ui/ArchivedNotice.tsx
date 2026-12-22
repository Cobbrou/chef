import type { Mission } from "@chef/domain";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";

import { useUnarchiveMission } from "../../../features/archive-mission";
import { useDesktopState } from "../../../shared/api";

export function ArchivedNotice({
  mission,
  active,
  stopping,
  stopReason,
  onStop,
}: {
  mission: Mission;
  active: boolean;
  stopping: boolean;
  stopReason: string | undefined;
  onStop(): void;
}) {
  const { connectionLost } = useDesktopState();
  const { unarchive, pending } = useUnarchiveMission(mission);

  return (
    <Alert role="note">
      <AlertTitle>This mission is archived</AlertTitle>
      <AlertDescription>
        It's read-only. Unarchive it to message the agent or change its files.
        {active && " The agent is still working on its last message."}
      </AlertDescription>
      <AlertAction>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || connectionLost}
          onClick={() => void unarchive()}
        >
          Unarchive
        </Button>
        {active && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-busy={stopping}
            disabled={stopReason !== undefined}
            title={stopReason}
            onClick={onStop}
          >
            Stop agent
          </Button>
        )}
      </AlertAction>
    </Alert>
  );
}
