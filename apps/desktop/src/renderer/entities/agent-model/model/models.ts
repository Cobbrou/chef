import type { AgentAccountModels, ModelPreference } from "@chef/domain";

export interface VisibleModel {
  id: string;
  name: string;
  description: string;
  custom: boolean;
  favorite: boolean;
  enabled: boolean;
  fastMode: boolean;
  reasoning: boolean;
}

export function visibleModels(
  catalog: AgentAccountModels | undefined,
  preferences: ReadonlyArray<ModelPreference>,
): VisibleModel[] {
  const available = catalog?.status === "available";
  const catalogById = new Map((catalog?.models ?? []).map((model) => [model.id, model]));
  const saved = new Set(preferences.map((preference) => preference.id));
  const entries: VisibleModel[] = [];

  for (const preference of preferences) {
    const model = catalogById.get(preference.id);

    if (!preference.custom && available && !model) continue;
    entries.push({
      id: preference.id,
      name: preference.custom ? (preference.name ?? preference.id) : (model?.name ?? preference.id),
      description: model?.description ?? "",
      custom: preference.custom,
      favorite: preference.favorite,
      enabled: preference.enabled,
      fastMode: model?.fastMode ?? false,
      reasoning: model?.reasoning ?? false,
    });
  }

  for (const model of catalog?.models ?? []) {
    if (saved.has(model.id)) continue;
    entries.push({ ...model, custom: false, favorite: false, enabled: true });
  }

  return entries;
}

export function parseLaunchArguments(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let started = false;
  let quote: "'" | '"' | null = null;

  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;

    if (quote === "'") {
      if (char === "'") quote = null;
      else current += char;

      continue;
    }

    if (char === "\\" && index + 1 < text.length) {
      const next = text[index + 1]!;

      if (quote === '"' && next !== '"' && next !== "\\") current += char;
      else {
        current += next;
        index++;
      }

      started = true;

      continue;
    }

    if (quote === '"') {
      if (char === '"') quote = null;
      else current += char;

      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) args.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }

  if (started) args.push(current);

  return args;
}

export function formatLaunchArguments(args: ReadonlyArray<string>): string {
  return args
    .map((arg) =>
      arg !== "" && !/[\s'"\\]/.test(arg)
        ? arg
        : `"${arg.replace(/["\\]/g, (char) => `\\${char}`)}"`,
    )
    .join(" ");
}
