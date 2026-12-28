import { changeRequestReference, forgeCopy, forgeKindOf } from "@chef/client-runtime/forge-copy";
import type { MergedPullRequest } from "@chef/client-runtime/work-done";
import type { Mission } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { ComposerToast } from "@chef/ui/components/composer";
import { Spinner } from "@chef/ui/components/spinner";
import { IconGitMerge } from "@pixilui/icons/react/git-merge";
import { useState } from "react";

import { useArchiveMission } from "../../../features/archive-mission";
import { DeleteMissionDialog } from "../../../features/delete-mission";

function mergedTitle(merged: ReadonlyArray<MergedPullRequest>): string {
  const [first] = merged;

  return first && merged.length === 1
    ? `${forgeCopy(first.provider).Request} ${changeRequestReference(first.provider, first.pullRequest.number)} is merged.`
    : `${merged.length} ${forgeCopy(forgeKindOf(merged.map(({ provider }) => provider))).requests} are merged.`;
}

export function MergedToast({
  mission,
  merged,
  onDismiss,
}: {
  mission: Mission;
  merged: ReadonlyArray<MergedPullRequest>;
  onDismiss: () => void;
}) {
  const { archive, pending } = useArchiveMission(mission);
  const [deleting, setDeleting] = useState(false);

  return (
    <ComposerToast
      icon={<IconGitMerge />}
      title={`${mergedTitle(merged)} Archive this mission?`}
      onDismiss={onDismiss}
      action={
        <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setDeleting(true)}
          >
            Delete…
          </Button>
          <Button type="button" size="sm" disabled={pending} onClick={() => void archive()}>
            {pending && <Spinner data-icon="inline-start" aria-hidden />}
            Archive
          </Button>
          <DeleteMissionDialog mission={mission} open={deleting} onOpenChange={setDeleting} />
        </>
      }
    />
  );
}
