import { methods } from "@agentclientprotocol/sdk";
import { ModelId, type AgentModel } from "@chef/domain";
import { Effect, Option, Schema } from "effect";

import { EngineOptionUnsupported } from "../EngineOptions";
import { request, type AcpAgent } from "./AcpConnection";

// SAFETY: `session/set_model` belongs to the unstable `models` shape that SDK 2.0.0 no longer types; agents that still expose that shape answer it.
const setModelMethod = "session/set_model";

const Text = Schema.optional(Schema.NullOr(Schema.String));

const SelectOption = Schema.Struct({
  value: Schema.String,
  name: Schema.String,
  description: Text,
});

const SelectGroup = Schema.Struct({ name: Schema.String, options: Schema.Array(SelectOption) });

const ModelOption = Schema.Struct({
  id: Schema.String,
  category: Text,
  type: Schema.Literal("select"),
  currentValue: Schema.String,
  options: Schema.Array(Schema.Union([SelectOption, SelectGroup])),
});

const LegacyModels = Schema.Struct({
  currentModelId: Schema.String,
  availableModels: Schema.Array(
    Schema.Struct({ modelId: Schema.String, name: Schema.String, description: Text }),
  ),
});

export interface AcpSessionModels {
  readonly configOptions?: ReadonlyArray<unknown> | null;
  readonly models?: unknown;
}

const isSelectGroup = Schema.is(SelectGroup);
const decodeModelOption = Schema.decodeUnknownOption(ModelOption);
const decodeLegacyModels = Schema.decodeUnknownOption(LegacyModels);
const isModelId = Schema.is(ModelId);

export type AcpModelSelector =
  | { readonly method: "config-option"; readonly configId: string }
  | { readonly method: "set-model" };

export interface AcpModelCatalog {
  readonly models: AgentModel[];
  readonly defaultModel: string | null;
  readonly selector: AcpModelSelector;
}

const agentModel = (id: string, name: string, description: string): AgentModel => ({
  id,
  name,
  description,
  fastMode: false,
  reasoning: false,
  effortLevels: [],
});

function catalog(
  models: readonly AgentModel[],
  current: string,
  selector: AcpModelSelector,
): AcpModelCatalog | null {
  const unique = [
    ...new Map(
      models.filter((model) => isModelId(model.id)).map((model) => [model.id, model]),
    ).values(),
  ];

  return unique.length
    ? {
        models: unique,
        defaultModel: unique.some((model) => model.id === current) ? current : null,
        selector,
      }
    : null;
}

// SAFETY: ACP agents publish their model list in session/new (or session/load): stable agents as a `configOptions` select of category "model", older ones as the unstable `models` state. An agent without either can't have its model chosen by Chef.
export function acpModelCatalog(session: AcpSessionModels): AcpModelCatalog | null {
  const option = (session.configOptions ?? [])
    .flatMap((entry) => Option.toArray(decodeModelOption(entry)))
    .find(
      (entry) => entry.category === "model" || (entry.category == null && entry.id === "model"),
    );

  if (option)
    return catalog(
      option.options.flatMap((entry) =>
        isSelectGroup(entry)
          ? entry.options.map((item) =>
              agentModel(item.value, item.name, item.description ?? entry.name),
            )
          : [agentModel(entry.value, entry.name, entry.description ?? "")],
      ),
      option.currentValue,
      { method: "config-option", configId: option.id },
    );

  return Option.match(decodeLegacyModels(session.models), {
    onNone: () => null,
    onSome: (legacy) =>
      catalog(
        legacy.availableModels.map((model) =>
          agentModel(model.modelId, model.name, model.description ?? ""),
        ),
        legacy.currentModelId,
        { method: "set-model" },
      ),
  });
}

export const selectAcpModel = (
  agent: AcpAgent,
  sessionId: string,
  models: AcpModelCatalog | null,
  model: string,
): Effect.Effect<void, Error> => {
  const name = agent.preset.displayName;

  if (!models)
    return Effect.fail(
      new EngineOptionUnsupported({
        option: "model",
        message: `${name} doesn't let Chef choose its model. Use its default model.`,
      }),
    );

  if (models.defaultModel === model) return Effect.void;

  const selector = models.selector;

  return request(agent, () =>
    selector.method === "config-option"
      ? agent.connection.agent.request(methods.agent.session.setConfigOption, {
          sessionId,
          configId: selector.configId,
          value: model,
        })
      : agent.connection.agent.request(setModelMethod, { sessionId, modelId: model }),
  ).pipe(
    Effect.mapError(
      (error) => new Error(`${name} couldn't switch to the model ${model}. ${error.message}`),
    ),
    Effect.asVoid,
  );
};
