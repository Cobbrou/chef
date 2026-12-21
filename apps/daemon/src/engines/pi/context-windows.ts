import { Option, Schema } from "effect";

const Window = Schema.Struct({ contextWindow: Schema.optional(Schema.Number) });

const ModelsJson = Schema.fromJsonString(
  Schema.Struct({
    providers: Schema.Record(
      Schema.String,
      Schema.Struct({
        models: Schema.optional(
          Schema.Array(Schema.Struct({ id: Schema.String, ...Window.fields })),
        ),
        modelOverrides: Schema.optional(Schema.Record(Schema.String, Window)),
      }),
    ),
  }),
);

const decodeModelsJson = Schema.decodeUnknownOption(ModelsJson);

const plainJson = (text: string) =>
  text
    .replace(/^\uFEFF/, "")
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) => (match.startsWith('"') ? match : ""))
    .replace(/"(?:\\.|[^"\\])*"|,(\s*[}\]])/g, (match, tail?: string) => tail ?? match);

export function modelsWithAssumedWindow(modelsJson: string): ReadonlySet<string> {
  const providers = Option.match(decodeModelsJson(plainJson(modelsJson)), {
    onNone: () => [],
    onSome: (config) => Object.entries(config.providers),
  });

  return new Set(
    providers.flatMap(([provider, { models = [], modelOverrides = {} }]) =>
      models.flatMap(({ id, contextWindow }) =>
        (contextWindow ?? modelOverrides[id]?.contextWindow) === undefined
          ? [`${provider}/${id}`]
          : [],
      ),
    ),
  );
}
