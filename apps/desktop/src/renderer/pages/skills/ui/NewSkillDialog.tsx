import { type SkillCatalog, skillDescriptionLimit } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@chef/ui/components/field";
import { Input } from "@chef/ui/components/input";
import { Spinner } from "@chef/ui/components/spinner";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { RequestError, userMessage } from "../../../shared/api";
import { CommandError } from "../../../shared/ui/command-error";
import { type ChangeSkills, isSkillName } from "../lib/skills";

type Problem = { field: "name" | "description" | "form"; message: string };

export function NewSkillDialog({
  open,
  onOpenChange,
  change,
  onCreated,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  change: ChangeSkills;
  onCreated(catalog: SkillCatalog, name: string): void;
}) {
  const [pending, setPending] = useState(false);
  const [session, setSession] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) setSession((value) => value + 1);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-full overflow-y-auto sm:max-w-lg" showCloseButton={!pending}>
        <NewSkillForm
          key={session}
          change={change}
          pending={pending}
          setPending={setPending}
          onCancel={() => onOpenChange(false)}
          onCreated={(catalog, name) => {
            onOpenChange(false);
            onCreated(catalog, name);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function NewSkillForm({
  change,
  pending,
  setPending,
  onCancel,
  onCreated,
}: {
  change: ChangeSkills;
  pending: boolean;
  setPending(pending: boolean): void;
  onCancel(): void;
  onCreated(catalog: SkillCatalog, name: string): void;
}) {
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const descriptionInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [problem, setProblem] = useState<Problem>();
  const trimmedName = name.trim();

  useEffect(() => {
    if (problem?.field === "name") nameInput.current?.focus();
    if (problem?.field === "description") descriptionInput.current?.focus();
  }, [problem]);

  function validate(): Problem | undefined {
    if (trimmedName.length === 0) return { field: "name", message: "Give the skill a name." };

    if (!isSkillName(trimmedName))
      return {
        field: "name",
        message: "Start with a letter or number, then use letters, numbers, - _ . or :",
      };

    if (description.trim().length === 0)
      return { field: "description", message: "Describe when Pi should use this skill." };

    return undefined;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;
    const invalid = validate();

    if (invalid) {
      setProblem(invalid);

      return;
    }

    setPending(true);
    setProblem(undefined);

    try {
      const catalog = await change({
        type: "create-skill",
        name: trimmedName,
        description: description.trim(),
        content: "",
      });

      setPending(false);
      onCreated(catalog, trimmedName);
    } catch (failure) {
      setProblem({
        field: failure instanceof RequestError && failure.field === "name" ? "name" : "form",
        message: userMessage(failure),
      });

      setPending(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      aria-label="New skill"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <DialogHeader>
        <DialogTitle>New skill</DialogTitle>
        <DialogDescription>
          Chef writes a SKILL.md that Pi can use in every project. You write its instructions next.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={problem?.field === "name" || undefined}>
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input
            ref={nameInput}
            id={`${id}-name`}
            value={name}
            disabled={pending}
            maxLength={128}
            spellCheck={false}
            autoComplete="off"
            autoFocus
            placeholder="review-pr"
            aria-invalid={problem?.field === "name" || undefined}
            onChange={(event) => {
              setName(event.target.value);

              if (problem?.field === "name") setProblem(undefined);
            }}
          />
          {problem?.field === "name" ? (
            <FieldError>{problem.message}</FieldError>
          ) : (
            <FieldDescription>Type /{trimmedName || "name"} to mention it.</FieldDescription>
          )}
        </Field>
        <Field data-invalid={problem?.field === "description" || undefined}>
          <FieldLabel htmlFor={`${id}-description`}>Description</FieldLabel>
          <Input
            ref={descriptionInput}
            id={`${id}-description`}
            value={description}
            disabled={pending}
            maxLength={skillDescriptionLimit}
            placeholder="Reviews a pull request for correctness and style"
            aria-invalid={problem?.field === "description" || undefined}
            onChange={(event) => {
              setDescription(event.target.value);

              if (problem?.field === "description") setProblem(undefined);
            }}
          />
          {problem?.field === "description" ? (
            <FieldError>{problem.message}</FieldError>
          ) : (
            <FieldDescription>Pi reads this to decide when the skill applies.</FieldDescription>
          )}
        </Field>
      </FieldGroup>
      {problem?.field === "form" && <CommandError message={problem.message} />}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending && <Spinner data-icon="inline-start" aria-hidden />}
          Create skill
        </Button>
      </DialogFooter>
    </form>
  );
}
