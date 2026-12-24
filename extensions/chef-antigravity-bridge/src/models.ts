import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Api, Model, ModelThinkingLevel } from "@earendil-works/pi-ai";
import { clampThinkingLevel } from "@earendil-works/pi-ai";
import { getAgentDir, type ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import { z } from "zod";

import { AntigravityError, lastLines, runAgy } from "./agy";

const listTimeoutMs = 30_000;
const freshForMs = 5 * 60_000;
const defaultModel = "default";
const geminiContext = 1_048_576;
const otherContext = 200_000;

const Listed = z.array(z.object({ id: z.string().min(1), label: z.string().min(1) }));

type Listed = z.infer<typeof Listed>;

const Cache = z.object({ checkedAt: z.number(), models: Listed });

const Listing = z.object({ command: z.object({ data: z.object({ models: Listed }) }) });

const Level = z.enum(["minimal", "low", "medium", "high", "xhigh", "max"]);

type Level = z.infer<typeof Level>;

const cachePath = (): string => join(getAgentDir(), "antigravity-bridge-models.json");

function cached(): z.infer<typeof Cache> {
  try {
    return Cache.parse(JSON.parse(readFileSync(cachePath(), "utf8")));
  } catch {
    return { checkedAt: 0, models: [] };
  }
}

export async function listModels(signal: AbortSignal): Promise<void> {
  const { code, stdout, stderr } = await runAgy(
    ["--output-format", "json", "models"],
    AbortSignal.any([signal, AbortSignal.timeout(listTimeoutMs)]),
  );

  const line = stdout.split("\n").find((text) => text.startsWith("{"));
  let models: Listed;

  try {
    models = Listing.parse(JSON.parse(line ?? "")).command.data.models;
  } catch {
    throw new AntigravityError(
      `The Antigravity CLI didn't list its models. ${lastLines(stderr) || `It exited with code ${code}.`}`,
    );
  }

  mkdirSync(dirname(cachePath()), { recursive: true, mode: 0o700 });
  writeFileSync(cachePath(), JSON.stringify({ checkedAt: Date.now(), models }), { mode: 0o600 });
}

export const modelsAreFresh = (): boolean => Date.now() - cached().checkedAt < freshForMs;

interface Family {
  readonly name: string;
  readonly levels: Set<Level>;
  bare: boolean;
}

function families(models: Listed): Map<string, Family> {
  const found = new Map<string, Family>();

  for (const { id, label } of models) {
    const dash = id.lastIndexOf("-");
    const level = Level.safeParse(id.slice(dash + 1));
    const key = level.success ? id.slice(0, dash) : id;
    const family = found.get(key) ?? {
      name: level.success ? label.replace(/ \([^()]*\)$/, "") : label,
      levels: new Set<Level>(),
      bare: false,
    };

    if (level.success) family.levels.add(level.data);
    else family.bare = true;

    found.set(key, family);
  }

  return found;
}

const chatModel = (id: string, name: string, contextWindow: number): ProviderModelConfig => ({
  id,
  name,
  reasoning: false,
  input: ["text", "image"],
  contextWindow,
  maxTokens: 65_536,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
});

export function pickerModels(): ProviderModelConfig[] {
  return [
    chatModel(defaultModel, "Antigravity default", geminiContext),
    ...[...families(cached().models)].map(([id, { name, levels, bare }]) => ({
      ...chatModel(id, name, id.startsWith("gemini") ? geminiContext : otherContext),
      reasoning: levels.size > 0,
      thinkingLevelMap: {
        off: bare ? "off" : null,
        ...Object.fromEntries(
          Level.options.map((level) => [level, levels.has(level) ? level : null]),
        ),
      },
    })),
  ];
}

export function modelSlug(
  model: Model<Api>,
  requested: ModelThinkingLevel | undefined,
): string | undefined {
  if (model.id === defaultModel) return undefined;
  if (!model.reasoning) return model.id;

  const level = clampThinkingLevel(model, requested ?? "off");

  return level === "off" ? model.id : `${model.id}-${level}`;
}
