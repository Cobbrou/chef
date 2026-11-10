import { IconTrashCan } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCan";
import type { InstalledSkill } from "@chef/domain";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@chef/ui/components/alert-dialog";
import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { useState } from "react";
import { toast } from "sonner";

import { userMessage } from "../../../shared/api";
import { CommandError } from "../../../shared/ui/command-error";
import type { ChangeSkills } from "../lib/skills";

export function RemoveSkillDialog({
  open,
  onOpenChange,
  skill,
  change,
  onRemoving,
  onRemoved,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  skill: InstalledSkill;
  change: ChangeSkills;
  onRemoving?(): void;
  onRemoved?(): void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const fromSkillsSh = skill.source.type === "skills.sh";

  async function remove() {
    setPending(true);
    setError(undefined);
    onRemoving?.();

    try {
      await change({ type: fromSkillsSh ? "remove-skill" : "delete-skill", name: skill.name });
    } catch (failure) {
      setError(userMessage(failure));
      setPending(false);

      return;
    }

    setPending(false);
    onOpenChange(false);
    onRemoved?.();
    toast.success(`${skill.name} ${fromSkillsSh ? "removed" : "deleted"}`);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <IconTrashCan />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {fromSkillsSh ? "Remove" : "Delete"} “{skill.name}”?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {fromSkillsSh
              ? "Removes it with the skills CLI. You can add it again from skills.sh."
              : `This deletes ${skill.directory} and every file in it.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <CommandError message={error} />}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() => void remove()}
          >
            {pending && <Spinner data-icon="inline-start" aria-hidden />}
            {fromSkillsSh ? "Remove" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
