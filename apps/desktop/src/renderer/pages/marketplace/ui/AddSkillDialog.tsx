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
import { toast } from "sonner";

import { desktop, RequestError, userMessage } from "../../../shared/api";
import { CommandError } from "../../../shared/ui/command-error";
import { type ChangeSkills, isSkillsSource } from "../lib/skills";

export type SkillOrigin = "source" | "folder";

const copy = {
  source: {
    title: "Add from skills.sh or Git",
    label: "Source",
    placeholder: "vercel-labs/agent-skills",
    help: "owner/repo adds every skill in it; owner/repo@skill adds one.",
    invalid: "Enter a repository like owner/repo, owner/repo@skill, or a Git URL.",
  },
  folder: {
    title: "Add from a folder",
    label: "Folder",
    placeholder: "~/skills/release-checklist",
    help: "The full path to a folder with a SKILL.md in it.",
    invalid: "Enter the full path to a folder.",
  },
} as const;

export function AddSkillDialog({
  origin,
  change,
  onClose,
}: {
  origin: SkillOrigin;
  change: ChangeSkills;
  onClose(): void;
}) {
  const [pending, setPending] = useState(false);

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent className="max-h-full overflow-y-auto sm:max-w-lg" showCloseButton={!pending}>
        <InstallForm
          origin={origin}
          change={change}
          pending={pending}
          setPending={setPending}
          onDone={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

function InstallForm({
  origin,
  change,
  pending,
  setPending,
  onDone,
}: {
  origin: SkillOrigin;
  change: ChangeSkills;
  pending: boolean;
  setPending(pending: boolean): void;
  onDone(): void;
}) {
  const id = useId();
  const text = copy[origin];
  const input = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState("");
  const [invalid, setInvalid] = useState<string>();
  const [error, setError] = useState<string>();
  const trimmed = source.trim();

  useEffect(() => {
    if (invalid) input.current?.focus();
  }, [invalid]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    if (trimmed.length === 0 || (origin === "source" && !isSkillsSource(trimmed))) {
      setInvalid(text.invalid);

      return;
    }

    setPending(true);
    setInvalid(undefined);
    setError(undefined);

    try {
      await change(
        origin === "source"
          ? { type: "install-skill", source: trimmed }
          : { type: "add-skill-folder", path: trimmed },
      );
    } catch (failure) {
      const message = userMessage(failure);

      if (origin === "folder" && failure instanceof RequestError && failure.field === "source")
        setInvalid(message);
      else setError(message);

      setPending(false);

      return;
    }

    setPending(false);
    onDone();
    toast.success(`Added from ${trimmed}`);
  }

  return (
    <form
      className="grid gap-4"
      aria-label={text.title}
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <DialogHeader>
        <DialogTitle>{text.title}</DialogTitle>
        <DialogDescription>
          {origin === "source" ? (
            <>
              Installs with the skills CLI, for every project. Find sources on{" "}
              <a href="https://skills.sh" target="_blank" rel="noreferrer" className="underline">
                skills.sh
              </a>
              .
            </>
          ) : (
            "Copies the folder into Chef’s skills, for every project."
          )}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={invalid !== undefined || undefined}>
          <FieldLabel htmlFor={`${id}-source`}>{text.label}</FieldLabel>
          <div className="flex gap-2">
            <Input
              ref={input}
              id={`${id}-source`}
              value={source}
              disabled={pending}
              spellCheck={false}
              autoComplete="off"
              placeholder={text.placeholder}
              aria-invalid={invalid !== undefined || undefined}
              onChange={(event) => {
                setSource(event.target.value);
                setInvalid(undefined);
              }}
            />
            {origin === "folder" && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  void desktop.chooseDirectory().then((path) => {
                    if (path === null) return;
                    setSource(path);
                    setInvalid(undefined);
                  })
                }
              >
                Choose…
              </Button>
            )}
          </div>
          {invalid ? (
            <FieldError>{invalid}</FieldError>
          ) : (
            <FieldDescription>{text.help}</FieldDescription>
          )}
        </Field>
      </FieldGroup>
      {error && <CommandError message={error} />}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending && <Spinner data-icon="inline-start" aria-hidden />}
          {pending ? "Installing…" : "Install"}
        </Button>
      </DialogFooter>
    </form>
  );
}
