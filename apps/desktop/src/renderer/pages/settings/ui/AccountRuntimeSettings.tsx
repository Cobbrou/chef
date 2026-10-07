import type { AgentAccountSettings } from "@chef/domain";
import { Input } from "@chef/ui/components/input";
import { useEffect, useId, useRef, useState } from "react";

import { formatLaunchArguments, parseLaunchArguments } from "../../../entities/agent-model";
import { desktop, userMessage } from "../../../shared/api";

type Field = "binaryPath" | "autoCompactWindow" | "launchArguments";

type Drafts = Record<Field, string>;

const autoCompactError = "Enter a whole number from 100,000 to 1,000,000, or leave it empty.";

function draftsFor(settings: AgentAccountSettings): Drafts {
  return {
    binaryPath: settings.binaryPath ?? "",
    autoCompactWindow:
      settings.autoCompactWindow === null ? "" : String(settings.autoCompactWindow),
    launchArguments: formatLaunchArguments(settings.launchArguments),
  };
}

export function AccountRuntimeSettings({
  agentAccountId,
  settings,
}: {
  agentAccountId: string;
  settings: AgentAccountSettings;
}) {
  const id = useId();
  const [drafts, setDrafts] = useState<Drafts>(() => draftsFor(settings));
  const [editing, setEditing] = useState<Field | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    const synced = draftsFor(settings);

    setDrafts((current) => ({
      binaryPath:
        editing === "binaryPath" || errors.binaryPath ? current.binaryPath : synced.binaryPath,
      autoCompactWindow:
        editing === "autoCompactWindow" || errors.autoCompactWindow
          ? current.autoCompactWindow
          : synced.autoCompactWindow,
      launchArguments:
        editing === "launchArguments" || errors.launchArguments
          ? current.launchArguments
          : synced.launchArguments,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  async function save(field: Field) {
    if (savingRef.current) return;
    setEditing(null);
    const binaryPath = drafts.binaryPath.trim() || null;
    const compactText = drafts.autoCompactWindow.replace(/[,_\s]/g, "");
    const autoCompactWindow = compactText === "" ? null : Number(compactText);

    if (
      autoCompactWindow !== null &&
      (!Number.isInteger(autoCompactWindow) ||
        autoCompactWindow < 100_000 ||
        autoCompactWindow > 1_000_000)
    ) {
      setErrors({ autoCompactWindow: autoCompactError });

      return;
    }

    const launchArguments = parseLaunchArguments(drafts.launchArguments);
    const synced = draftsFor({ ...settings, binaryPath, autoCompactWindow, launchArguments });

    if (
      binaryPath === settings.binaryPath &&
      autoCompactWindow === settings.autoCompactWindow &&
      launchArguments.length === settings.launchArguments.length &&
      launchArguments.every((arg, index) => arg === settings.launchArguments[index])
    ) {
      setErrors({});
      setDrafts(synced);

      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      await desktop.request({
        type: "set-agent-account-runtime",
        agentAccountId,
        binaryPath,
        launchArguments,
        autoCompactWindow,
      });

      setErrors({});
      setDrafts(synced);
    } catch (cause) {
      setErrors({ [field]: userMessage(cause) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function row(
    name: Field,
    label: string,
    description: string,
    placeholder: string,
    numeric = false,
  ) {
    const error = errors[name];
    const inputId = `${id}-${name}`;

    return (
      <div className="flex items-center gap-3 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="block text-sm">
            {label}
          </label>
          <div id={`${inputId}-description`} className="text-xs text-muted-foreground">
            {description}
          </div>
          {error && (
            <div id={`${inputId}-error`} role="alert" className="mt-1 text-xs text-destructive">
              {error}
            </div>
          )}
        </div>
        <Input
          id={inputId}
          className="w-56 shrink-0"
          autoComplete="off"
          spellCheck={false}
          inputMode={numeric ? "numeric" : undefined}
          placeholder={placeholder}
          value={drafts[name]}
          readOnly={saving}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? `${inputId}-description ${inputId}-error` : `${inputId}-description`
          }
          onFocus={() => setEditing(name)}
          onChange={(event) => {
            const value = event.target.value;

            setDrafts((current) => ({ ...current, [name]: value }));
          }}
          onBlur={() => void save(name)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void save(name);
            }
          }}
        />
      </div>
    );
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2">
      <h3 id={`${id}-title`} className="text-xs font-medium text-muted-foreground">
        Runtime
      </h3>
      <div className="divide-y rounded-md border">
        {row("binaryPath", "Binary path", "Leave empty to detect it automatically.", "claude")}
        {row(
          "autoCompactWindow",
          "Auto-compact after",
          "100,000–1,000,000 tokens. Empty uses Claude's default.",
          "e.g. 300000",
          true,
        )}
        {row("launchArguments", "Launch arguments", "Added when a Run starts.", "e.g. --chrome")}
      </div>
    </section>
  );
}
