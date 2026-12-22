import {
  defaultAutoEffortCeiling,
  type AgentAccount,
  type AgentAccountSettings,
  type EffortLevel,
} from "@chef/domain";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { useId, useRef, useState } from "react";

import {
  autoEffortLabel,
  effortLabels,
  providerDefault,
  visibleModels,
} from "../../../entities/agent-model";
import { ModelSelector } from "../../../features/select-model";
import { desktop, userMessage } from "../../../shared/api";
import { engineSupports, type EngineAccount } from "../../../shared/lib/engine-capabilities";
import { useEnvironmentStore } from "../../../shared/model";
import { SettingsSection, settingsCard } from "./SettingsLayout";

const CLI = "cli";
const AUTO = "auto";

export function AccountDefaultSettings({
  account,
  harness,
  settings,
}: {
  account: AgentAccount & EngineAccount;
  harness: string;
  settings: AgentAccountSettings;
}) {
  const id = useId();
  const agentAccountId = account.id;
  const { accountModels } = useEnvironmentStore();
  const catalog = accountModels[agentAccountId]?.models;
  const models = visibleModels(catalog, settings.models);
  const fallback = providerDefault(catalog, settings, models);
  const harnessDefault = models.find((model) => model.id === catalog?.defaultModel);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const harnessLabel = harnessDefault
    ? `${harness} default (${harnessDefault.name})`
    : `${harness} default`;

  const levels = engineSupports(account, "options.effort")
    ? (fallback.model?.effortLevels ?? [])
    : [];

  // SAFETY: Auto defers the default effort to a classifier model at run time; without one the option shows disabled with a reason, mirroring the composer.
  const autoAvailable = catalog?.hasClassifier ?? false;
  const titles = engineSupports(account, "tools.structuredOutput");
  const effortItems: { value: string; label: string; disabled?: boolean }[] = [
    {
      value: AUTO,
      label: autoAvailable ? autoEffortLabel : `${autoEffortLabel} — link a classifier model`,
      disabled: !autoAvailable,
    },
    { value: CLI, label: `${harness} default` },
    ...levels.map((level) => ({ value: level, label: effortLabels[level] })),
  ];

  // SAFETY: a ceiling caps Auto; only levels Auto could resolve to (low and up) are candidates, and the control shows only when a classifier model makes Auto usable.
  const ceilingLevels: EffortLevel[] = levels.filter(
    (level) => level !== "off" && level !== "minimal",
  );

  const configuredCeiling = settings.autoEffortCeiling ?? defaultAutoEffortCeiling;
  // SAFETY: the resolver caps Auto at min(ceiling, the model's top tier), so when the configured ceiling is above what the model exposes, show the model's top tier — the level that actually applies.
  const currentCeiling = ceilingLevels.includes(configuredCeiling)
    ? configuredCeiling
    : (ceilingLevels.at(-1) ?? configuredCeiling);

  const ceilingItems = ceilingLevels.map((level) => ({ value: level, label: effortLabels[level] }));

  async function persist(model: string | null, effort: EffortLevel | null, effortAuto: boolean) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);

    try {
      await desktop.request({
        type: "set-agent-account-default",
        agentAccountId,
        model,
        effort,
        effortAuto,
      });
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function persistTitle(model: string | null) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);

    try {
      await desktop.request({ type: "set-agent-account-title-model", agentAccountId, model });
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function persistCeiling(ceiling: EffortLevel) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);

    try {
      await desktop.request({
        type: "set-agent-account-auto-effort-ceiling",
        agentAccountId,
        ceiling,
      });
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function changeCeiling(value: string | null) {
    const ceiling = ceilingLevels.find((level) => level === value);

    if (ceiling && ceiling !== currentCeiling) void persistCeiling(ceiling);
  }

  function changeModel(model: string | null) {
    const next = models.find((item) => item.id === (model ?? catalog?.defaultModel));
    const effort =
      settings.defaultEffort && next?.effortLevels.includes(settings.defaultEffort)
        ? settings.defaultEffort
        : null;

    const auto = (settings.defaultEffortAuto ?? false) && autoAvailable;

    if (
      model !== settings.defaultModel ||
      effort !== settings.defaultEffort ||
      auto !== (settings.defaultEffortAuto ?? false)
    )
      void persist(model, auto ? null : effort, auto);
  }

  function changeEffort(value: string | null) {
    const auto = value === AUTO;
    const effort = auto ? null : (levels.find((level) => level === value) ?? null);

    if (effort !== settings.defaultEffort || auto !== (settings.defaultEffortAuto ?? false))
      void persist(settings.defaultModel, effort, auto);
  }

  function changeTitleModel(model: string | null) {
    if (model !== settings.titleModel) void persistTitle(model);
  }

  return (
    <SettingsSection title="Default model">
      <div className={settingsCard}>
        <div className="flex items-center gap-3 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <label id={`${id}-model-label`} htmlFor={`${id}-model`} className="block text-sm">
              Model
            </label>
            <div id={`${id}-model-description`} className="text-xs text-muted-foreground">
              Used when a thread picks Default.
            </div>
          </div>
          <div className="flex w-72 max-w-1/2 shrink-0 justify-end">
            <ModelSelector
              value={{ agentAccountId, model: settings.defaultModel }}
              onValueChange={(choice) => changeModel(choice.model)}
              defaultOption={{
                label: `${harness} default`,
                name: harnessDefault?.name,
                description: `Let ${harness} choose the model`,
              }}
              placeholder="Select model"
              disabled={saving}
              triggerProps={{
                id: `${id}-model`,
                "aria-labelledby": `${id}-model-label ${id}-model`,
                "aria-describedby": `${id}-model-description`,
              }}
            />
          </div>
        </div>
        {levels.length > 0 && (
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-effort`} className="block text-sm">
                Effort
              </label>
              <div id={`${id}-effort-description`} className="text-xs text-muted-foreground">
                Used with the default model unless a thread picks another effort.
              </div>
            </div>
            <Select
              items={effortItems}
              value={
                autoAvailable && settings.defaultEffortAuto
                  ? AUTO
                  : settings.defaultEffort && levels.includes(settings.defaultEffort)
                    ? settings.defaultEffort
                    : CLI
              }
              disabled={saving}
              onValueChange={changeEffort}
            >
              <SelectTrigger
                id={`${id}-effort`}
                className="w-72 shrink-0"
                aria-describedby={`${id}-effort-description`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {effortItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {autoAvailable && ceilingItems.length > 0 && (
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-ceiling`} className="block text-sm">
                Auto thinking ceiling
              </label>
              <div id={`${id}-ceiling-description`} className="text-xs text-muted-foreground">
                Highest effort the Auto picker may resolve to.
              </div>
            </div>
            <Select
              items={ceilingItems}
              value={currentCeiling}
              disabled={saving}
              onValueChange={changeCeiling}
            >
              <SelectTrigger
                id={`${id}-ceiling`}
                className="w-72 shrink-0"
                aria-describedby={`${id}-ceiling-description`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ceilingItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {titles && (
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <label
                id={`${id}-title-model-label`}
                htmlFor={`${id}-title-model`}
                className="block text-sm"
              >
                Title model
              </label>
              <div id={`${id}-title-model-description`} className="text-xs text-muted-foreground">
                Names new threads in the background.
              </div>
            </div>
            <div className="flex w-72 max-w-1/2 shrink-0 justify-end">
              <ModelSelector
                value={{ agentAccountId, model: settings.titleModel }}
                onValueChange={(choice) => changeTitleModel(choice.model)}
                defaultOption={{
                  label: "Same as default model",
                  name: fallback.model?.name ?? fallback.id ?? harnessLabel,
                  description: "Follows the default model above",
                }}
                placeholder="Select model"
                disabled={saving}
                triggerProps={{
                  id: `${id}-title-model`,
                  "aria-labelledby": `${id}-title-model-label ${id}-title-model`,
                  "aria-describedby": `${id}-title-model-description`,
                }}
              />
            </div>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </SettingsSection>
  );
}
