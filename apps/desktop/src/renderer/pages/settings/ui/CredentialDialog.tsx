import {
  type AgentAvatarId,
  type AgentCredential,
  botAvatar,
  credentialLabelLimit,
  credentialNamePattern,
  defaultAgentName,
  piAvatar,
} from "@chef/domain";
import type { Snapshot } from "@chef/protocol";
import { Button } from "@chef/ui/components/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@chef/ui/components/combobox";
import {
  Dialog,
  DialogClose,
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@chef/ui/components/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Spinner } from "@chef/ui/components/spinner";
import { IconAgent } from "@pixilui/icons/react/agent";
import { IconHide } from "@pixilui/icons/react/hide";
import { IconReveal } from "@pixilui/icons/react/reveal";
import { useId, useRef, useState } from "react";

import { desktop, localServerId, serverOf, userMessage } from "../../../shared/api";
import { AgentAvatar } from "../../../shared/ui/agent-avatar";
import { CommandError } from "../../../shared/ui/command-error";

interface Machine {
  readonly id: string;
  readonly name: string;
  readonly snapshot: Snapshot;
  readonly connected: boolean;
}

interface HolderChoice {
  readonly value: string;
  readonly label: string;
  readonly avatar: AgentAvatarId | null;
}

type InputName = "label" | "name" | "value";

type FieldName = InputName | "holders";

type Problem = { readonly field: FieldName | null; readonly message: string };

const validName = new RegExp(credentialNamePattern);

const suggestedName = (label: string) =>
  label
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^[^A-Z]+/, "")
    .slice(0, 64)
    .replace(/_$/, "");

export function CredentialDialog({
  open,
  onOpenChange,
  credential,
  machines,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  credential: AgentCredential | null;
  machines: ReadonlyArray<Machine>;
}) {
  const busy = useRef(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy.current) onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-full overflow-y-auto sm:max-w-lg" showCloseButton={false}>
        <CredentialEditor
          key={credential?.id ?? "new"}
          credential={credential}
          machines={machines}
          onBusy={(next) => {
            busy.current = next;
          }}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function HolderIcon({ avatar }: { avatar: AgentAvatarId | null }) {
  return avatar ? (
    <AgentAvatar avatar={avatar} className="size-5 shrink-0" />
  ) : (
    <span className="grid size-5 shrink-0 place-items-center">
      <IconAgent aria-hidden="true" className="size-4" />
    </span>
  );
}

function CredentialEditor({
  credential: edited,
  machines,
  onBusy,
  onSaved,
}: {
  credential: AgentCredential | null;
  machines: ReadonlyArray<Machine>;
  onBusy(busy: boolean): void;
  onSaved(): void;
}) {
  const id = useId();
  const [label, setLabel] = useState(edited?.label ?? "");
  const [typedName, setTypedName] = useState(edited?.name ?? null);
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const [machineId, setMachineId] = useState(edited ? serverOf(edited.id) : localServerId);
  const [holderIds, setHolderIds] = useState<ReadonlyArray<string>>(edited?.holderIds ?? ["all"]);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const inputs = useRef(new Map<InputName, HTMLInputElement>());
  const holdersTrigger = useRef<HTMLButtonElement>(null);
  const name = typedName ?? suggestedName(label);
  const snapshot = machines.find((machine) => machine.id === machineId)?.snapshot;
  const replaced = snapshot?.credentials?.find(
    (credential) =>
      credential.id !== edited?.id &&
      credential.name === name &&
      credential.holderIds.some((holderId) => holderIds.includes(holderId)),
  );

  const holders: ReadonlyArray<HolderChoice> = [
    { value: "all", label: "All agents", avatar: null },
    { value: "pi", label: defaultAgentName, avatar: piAvatar },
    ...(snapshot?.bots ?? [])
      .filter((bot) => bot.archivedAt === null || edited?.holderIds.includes(bot.id))
      .map((bot) => ({ value: bot.id, label: bot.name, avatar: botAvatar(bot) })),
  ];

  const holderNames = new Map(holders.map((holder) => [holder.value, holder.label]));
  const avatars = new Map(holders.map((holder) => [holder.value, holder.avatar]));
  const places = machines
    .filter((machine) => machine.connected && machine.snapshot.credentials !== undefined)
    .map((machine) => ({ value: machine.id, label: machine.name }));

  const VisibilityIcon = shown ? IconHide : IconReveal;

  const register = (field: InputName) => (element: HTMLInputElement | null) => {
    if (element) inputs.current.set(field, element);
    else inputs.current.delete(field);
  };

  const messageFor = (field: FieldName) => (problem?.field === field ? problem.message : null);

  const invalid = (): Problem | null => {
    if (!label.trim()) return { field: "label", message: "Enter a label." };

    if (!validName.test(name))
      return {
        field: "name",
        message:
          "Use 3 to 64 capital letters, digits and underscores, starting with a letter, like STRIPE_API_KEY.",
      };

    if (!edited && !value.trim()) return { field: "value", message: "Enter the value." };

    return holderIds.length > 0
      ? null
      : { field: "holders", message: "Choose at least one agent." };
  };

  const save = async () => {
    if (pending) return;
    const found = invalid();
    setProblem(found);

    if (found) {
      if (found.field === "holders") holdersTrigger.current?.focus();
      else if (found.field) inputs.current.get(found.field)?.focus();

      return;
    }

    setPending(true);
    onBusy(true);

    try {
      await desktop.request(
        edited
          ? {
              type: "update-credential",
              credentialId: edited.id,
              name,
              label: label.trim(),
              value: value.trim() ? value : null,
              holderIds,
            }
          : { type: "save-credential", name, label: label.trim(), value, holderIds },
        machineId,
      );

      onSaved();
    } catch (cause) {
      setProblem({ field: null, message: userMessage(cause) });
    } finally {
      setPending(false);
      onBusy(false);
    }
  };

  const labelProblem = messageFor("label");
  const nameProblem = messageFor("name");
  const valueProblem = messageFor("value");
  const holdersProblem = messageFor("holders");

  return (
    <form
      className="contents"
      noValidate
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{edited ? "Edit credential" : "Add a credential"}</DialogTitle>
        <DialogDescription>
          Agents use it by name in their commands and don't see the value.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={labelProblem ? true : undefined}>
          <FieldLabel htmlFor={`${id}-label`}>Label</FieldLabel>
          <Input
            id={`${id}-label`}
            ref={register("label")}
            autoFocus
            autoComplete="off"
            maxLength={credentialLabelLimit}
            placeholder="Stripe API key"
            aria-invalid={labelProblem !== null}
            aria-describedby={labelProblem ? `${id}-label-error` : undefined}
            value={label}
            disabled={pending}
            onChange={(event) => {
              setLabel(event.target.value);
              setProblem(null);
            }}
          />
          {labelProblem && <FieldError id={`${id}-label-error`}>{labelProblem}</FieldError>}
        </Field>
        <Field data-invalid={nameProblem ? true : undefined}>
          <FieldLabel htmlFor={`${id}-name`}>Variable name</FieldLabel>
          <Input
            id={`${id}-name`}
            ref={register("name")}
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            placeholder="STRIPE_API_KEY"
            aria-invalid={nameProblem !== null}
            aria-describedby={`${id}-name-help`}
            value={name}
            disabled={pending}
            onChange={(event) => {
              setTypedName(event.target.value.toUpperCase());
              setProblem(null);
            }}
          />
          {nameProblem ? (
            <FieldError id={`${id}-name-help`}>{nameProblem}</FieldError>
          ) : (
            <FieldDescription id={`${id}-name-help`}>
              {replaced
                ? `Replaces the saved ${replaced.label}${holderIds.includes("all") ? "" : " for the agents you chose"}.`
                : "The environment variable agents use in commands."}
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={valueProblem ? true : undefined}>
          <FieldLabel htmlFor={`${id}-value`}>Value</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id={`${id}-value`}
              ref={register("value")}
              type={shown ? "text" : "password"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={valueProblem !== null}
              aria-describedby={
                valueProblem ? `${id}-value-error` : edited ? `${id}-value-help` : undefined
              }
              value={value}
              disabled={pending}
              onChange={(event) => {
                setValue(event.target.value);
                setProblem(null);
              }}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                disabled={pending}
                aria-label={shown ? "Hide the value" : "Show the value"}
                onClick={() => setShown(!shown)}
              >
                <VisibilityIcon aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {valueProblem ? (
            <FieldError id={`${id}-value-error`}>{valueProblem}</FieldError>
          ) : (
            edited && (
              <FieldDescription id={`${id}-value-help`}>
                Leave it empty to keep the saved value.
              </FieldDescription>
            )
          )}
        </Field>
        {!edited && places.length > 1 && (
          <Field>
            <FieldLabel htmlFor={`${id}-machine`}>Save on</FieldLabel>
            <Select
              items={places}
              value={machineId}
              disabled={pending}
              onValueChange={(next) => {
                if (next === null) return;
                setMachineId(next);
                setHolderIds(["all"]);
                setProblem(null);
              }}
            >
              <SelectTrigger id={`${id}-machine`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {places.map((place) => (
                  <SelectItem key={place.value} value={place.value}>
                    {place.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field data-invalid={holdersProblem ? true : undefined}>
          <FieldLabel id={`${id}-holders-label`} htmlFor={`${id}-holders`}>
            Available to
          </FieldLabel>
          <Combobox
            multiple
            items={holders.map((holder) => holder.value)}
            itemToStringLabel={(item: string) => holderNames.get(item) ?? item}
            value={[...holderIds]}
            disabled={pending}
            onValueChange={(next: string[]) => {
              const all = next.includes("all") && !holderIds.includes("all");
              setHolderIds(all ? ["all"] : next.filter((holderId) => holderId !== "all"));
              setProblem(null);
            }}
          >
            <ComboboxTrigger
              render={<Button variant="outline" className="w-full" />}
              id={`${id}-holders`}
              ref={holdersTrigger}
              aria-labelledby={`${id}-holders-label ${id}-holders`}
              aria-invalid={holdersProblem !== null}
              aria-describedby={holdersProblem ? `${id}-holders-error` : undefined}
            >
              <span className="min-w-0 flex-1 truncate text-left">
                {holderIds.length === 0
                  ? "Choose agents"
                  : holders
                      .flatMap((holder) => (holderIds.includes(holder.value) ? [holder.label] : []))
                      .join(", ")}
              </span>
            </ComboboxTrigger>
            <ComboboxContent>
              <ComboboxInput
                showTrigger={false}
                placeholder="Search agents"
                aria-label="Search agents"
              />
              <ComboboxEmpty>No agents match.</ComboboxEmpty>
              <ComboboxList>
                {(item: string) => (
                  <ComboboxItem key={item} value={item}>
                    <HolderIcon avatar={avatars.get(item) ?? null} />
                    <span className="truncate">{holderNames.get(item) ?? item}</span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          {holdersProblem && <FieldError id={`${id}-holders-error`}>{holdersProblem}</FieldError>}
        </Field>
      </FieldGroup>
      {problem?.field === null && <CommandError message={problem.message} />}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
          Cancel
        </DialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" aria-hidden />}
          {edited ? "Save" : replaced ? "Replace" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
