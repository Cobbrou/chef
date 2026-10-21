import { IconPlusSmall } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusSmall";
import { IconTrashCan } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCan";
import type { CustomAcpAgentSummary } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import { Label } from "@chef/ui/components/label";
import { Spinner } from "@chef/ui/components/spinner";
import { useId, useRef, useState, type ReactNode } from "react";

import { formatLaunchArguments, parseLaunchArguments } from "../../../entities/agent-model";
import { userMessage } from "../../../shared/api";

export interface CustomAcpAgentValues {
  name: string;
  command: string;
  args: string[];
  // SAFETY: null keeps the value saved in the daemon, which the renderer never receives.
  env: Record<string, string | null>;
}

interface EnvironmentRow {
  readonly id: string;
  readonly key: string;
  readonly value: string;
  readonly saved: boolean;
}

const variableName = /^[A-Za-z_][A-Za-z0-9_]*$/;

const newRow = (): EnvironmentRow => ({
  id: crypto.randomUUID(),
  key: "",
  value: "",
  saved: false,
});

export function CustomAcpAgentForm({
  initial,
  submitLabel,
  footer,
  onSubmit,
}: {
  initial?: { name: string; customAgent: CustomAcpAgentSummary };
  submitLabel: string;
  footer: (submit: ReactNode) => ReactNode;
  onSubmit: (values: CustomAcpAgentValues) => Promise<void>;
}) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [command, setCommand] = useState(initial?.customAgent.command ?? "");
  const [args, setArgs] = useState(formatLaunchArguments(initial?.customAgent.args ?? []));
  const [rows, setRows] = useState<EnvironmentRow[]>(
    () =>
      initial?.customAgent.envKeys.map((key) => ({
        id: crypto.randomUUID(),
        key,
        value: "",
        saved: true,
      })) ?? [],
  );

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const addVariable = useRef<HTMLButtonElement>(null);

  const updateRow = (rowId: string, change: Partial<EnvironmentRow>) =>
    setRows((current) => current.map((row) => (row.id === rowId ? { ...row, ...change } : row)));

  const removeRow = (rowId: string) => {
    setRows((current) => current.filter((row) => row.id !== rowId));
    setError(null);
    addVariable.current?.focus();
  };

  const filledRows = rows.filter((row) => row.key.trim() || row.value);

  function problem(): string | null {
    if (!name.trim() || name.trim().length > 64) return "Enter a name between 1 and 64 characters.";
    if (!command.trim()) return "Enter the command that starts the agent.";

    const keys = new Set<string>();

    for (const row of filledRows) {
      const key = row.key.trim();

      if (!variableName.test(key))
        return `"${key}" isn't a valid environment variable name. Use letters, digits and underscores, and don't start with a digit.`;

      if (keys.has(key)) return `${key} is listed twice. Keep one value for it.`;
      keys.add(key);
    }

    return null;
  }

  async function submit() {
    if (submitting) return;
    const invalid = problem();

    if (invalid) {
      setError(invalid);

      return;
    }

    const prepared: CustomAcpAgentValues = {
      name: name.trim(),
      command: command.trim(),
      args: parseLaunchArguments(args),
      env: Object.fromEntries(
        filledRows.map((row) => [row.key.trim(), row.saved && !row.value ? null : row.value]),
      ),
    };

    setError(null);
    setSubmitting(true);

    try {
      await onSubmit(prepared);
    } catch (cause) {
      setError(userMessage(cause));
      nameInput.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      aria-describedby={error ? `${id}-error` : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          ref={nameInput}
          autoFocus
          autoComplete="off"
          maxLength={64}
          placeholder="e.g. Gemini"
          value={name}
          readOnly={submitting}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-command`}>Command</Label>
        <Input
          id={`${id}-command`}
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. gemini or /usr/local/bin/goose"
          value={command}
          readOnly={submitting}
          aria-describedby={`${id}-command-help`}
          onChange={(event) => setCommand(event.target.value)}
        />
        <p id={`${id}-command-help`} className="text-xs text-muted-foreground">
          A name on PATH or an absolute path. The agent must speak ACP on stdio.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-args`}>Arguments</Label>
        <Input
          id={`${id}-args`}
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. --experimental-acp"
          value={args}
          readOnly={submitting}
          onChange={(event) => setArgs(event.target.value)}
        />
      </div>
      <fieldset className="space-y-2" aria-describedby={`${id}-env-help`}>
        <legend className="text-sm font-medium">Environment</legend>
        <p id={`${id}-env-help`} className="text-xs text-muted-foreground">
          Values are kept in Chef's local data and never shown again. Leave a saved value empty to
          keep it.
        </p>
        {rows.map((row) => (
          <div key={row.id} className="flex items-center gap-2">
            <Input
              className="min-w-0 flex-1"
              aria-label="Variable name"
              autoComplete="off"
              spellCheck={false}
              placeholder="NAME"
              value={row.key}
              readOnly={submitting}
              onChange={(event) => updateRow(row.id, { key: event.target.value, saved: false })}
            />
            <Input
              className="min-w-0 flex-1"
              type="password"
              aria-label={`Value of ${row.key.trim() || "the new variable"}`}
              autoComplete="off"
              placeholder={row.saved ? "Saved value" : "Value"}
              value={row.value}
              readOnly={submitting}
              onChange={(event) => updateRow(row.id, { value: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${row.key.trim() || "this variable"}`}
              disabled={submitting}
              onClick={() => removeRow(row.id)}
            >
              <IconTrashCan aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button
          ref={addVariable}
          type="button"
          variant="outline"
          size="sm"
          disabled={submitting}
          onClick={() => setRows((current) => [...current, newRow()])}
        >
          <IconPlusSmall aria-hidden="true" />
          Add variable
        </Button>
      </fieldset>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {footer(
        <Button type="submit" disabled={submitting}>
          {submitting && <Spinner />}
          {submitLabel}
        </Button>,
      )}
    </form>
  );
}
