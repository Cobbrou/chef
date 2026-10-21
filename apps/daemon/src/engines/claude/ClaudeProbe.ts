import {
  query,
  type ModelInfo,
  type Query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { AgentModel, EffortLevel, type AgentAccountUsage } from "@chef/domain";
import { Effect, Option, Schema } from "effect";

import { attempt, runPromise } from "../../errors";
import { makeEngineProcessGroup, type ProcessExit } from "../EngineProcess";

const decodeAgentModel = Schema.decodeUnknownOption(AgentModel);
const isEffortLevel = Schema.is(EffortLevel);

const UsageWindow = Schema.Struct({
  utilization: Schema.NullOr(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 100 }))),
  resets_at: Schema.NullOr(Schema.String),
});

const NativeUsage = Schema.Struct({
  subscription_type: Schema.NullOr(Schema.String),
  rate_limits_available: Schema.Boolean,
  rate_limits: Schema.NullOr(
    Schema.Struct({
      five_hour: Schema.optional(Schema.NullOr(UsageWindow)),
      seven_day: Schema.optional(Schema.NullOr(UsageWindow)),
      seven_day_opus: Schema.optional(Schema.NullOr(UsageWindow)),
      seven_day_sonnet: Schema.optional(Schema.NullOr(UsageWindow)),
      seven_day_oauth_apps: Schema.optional(Schema.NullOr(UsageWindow)),
      model_scoped: Schema.optional(
        Schema.Array(
          Schema.Struct({
            ...UsageWindow.fields,
            display_name: Schema.String,
          }),
        ),
      ),
    }),
  ),
});

type SubscriptionUsage = Omit<AgentAccountUsage, "agentAccountId">;

export async function readClaudeUsage(
  executable: string,
  environment: NodeJS.ProcessEnv,
  cwd: string,
  signal: AbortSignal,
): Promise<SubscriptionUsage> {
  signal.throwIfAborted();
  const unavailable: SubscriptionUsage = {
    status: "unavailable",
    subscriptionType: null,
    windows: [],
    message: "Quota unavailable. Update Claude Code or refresh providers.",
  };

  return probeClaude(executable, environment, cwd, signal, unavailable, async (native) => {
    await native.initializationResult();

    const response = await native.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
      skipBehaviors: true,
    });

    const decoded = Schema.decodeUnknownOption(NativeUsage)(response);

    if (Option.isNone(decoded)) return unavailable;
    const usage = decoded.value;

    if (!usage.rate_limits_available || !usage.rate_limits)
      return { ...unavailable, subscriptionType: usage.subscription_type };

    const windows: Array<AgentAccountUsage["windows"][number]> = [];
    const labels = [
      ["five_hour", "5-hour"],
      ["seven_day", "Weekly"],
      ["seven_day_opus", "Weekly Opus"],
      ["seven_day_sonnet", "Weekly Sonnet"],
      ["seven_day_oauth_apps", "Weekly OAuth apps"],
    ] as const;

    const addWindow = (id: string, label: string, window: typeof UsageWindow.Type) => {
      const resetsAt = window.resets_at;
      windows.push({
        id,
        label,
        utilization: window.utilization,
        resetsAt: resetsAt !== null && Number.isFinite(Date.parse(resetsAt)) ? resetsAt : null,
      });
    };

    for (const [id, label] of labels) {
      const window = usage.rate_limits[id];

      if (window) addWindow(id, label, window);
    }

    usage.rate_limits.model_scoped?.forEach((window, index) =>
      addWindow(`model_${index}`, `Weekly ${window.display_name}`, window),
    );

    if (!windows.some((window) => window.utilization !== null))
      return { ...unavailable, subscriptionType: usage.subscription_type };

    return {
      status: "available",
      subscriptionType: usage.subscription_type,
      windows,
      message: null,
    };
  });
}

export async function readClaudeModels(
  executable: string,
  environment: NodeJS.ProcessEnv,
  cwd: string,
  signal: AbortSignal,
): Promise<{ models: AgentModel[]; defaultModel: string | null } | null> {
  signal.throwIfAborted();

  return probeClaude(executable, environment, cwd, signal, null, async (native) =>
    claudeModels(await native.supportedModels()),
  );
}

export function claudeModels(reported: ReadonlyArray<ModelInfo>): {
  models: AgentModel[];
  defaultModel: string | null;
} {
  const models: AgentModel[] = [];

  for (const model of reported) {
    if (model.value === "default") continue;

    const decoded = decodeAgentModel({
      id: model.value,
      name: model.displayName,
      description: model.description,
      fastMode: model.supportsFastMode ?? false,
      reasoning: Boolean(model.supportsEffort || model.supportsAdaptiveThinking),
      effortLevels: (model.supportedEffortLevels ?? []).filter(isEffortLevel),
    });

    if (Option.isSome(decoded) && !models.some((item) => item.id === decoded.value.id))
      models.push(decoded.value);
  }

  const harnessDefault = reported.find((model) => model.value === "default")?.resolvedModel;
  const defaultModel = harnessDefault
    ? reported.find(
        (model) =>
          model.value !== "default" &&
          (model.resolvedModel ?? model.value) === harnessDefault &&
          models.some((item) => item.id === model.value),
      )?.value
    : undefined;

  return { models, defaultModel: defaultModel ?? null };
}

function probeClaude<T>(
  executable: string,
  environment: NodeJS.ProcessEnv,
  cwd: string,
  signal: AbortSignal,
  fallback: T,
  read: (native: Query) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const held = Promise.withResolvers<void>();

  const noPrompt: AsyncIterable<SDKUserMessage> = {
    [Symbol.asyncIterator]: () => ({
      next: async () => {
        await held.promise;

        return { done: true, value: undefined };
      },
    }),
  };

  const exits: Array<Effect.Effect<ProcessExit>> = [];
  let activeQuery: Query | undefined;
  let rejectInterrupted!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    rejectInterrupted = () => reject(new Error("Claude Code probe interrupted."));
    controller.signal.addEventListener("abort", rejectInterrupted, { once: true });
  });

  const timer = setTimeout(() => controller.abort(), 10_000);

  return runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const processes = yield* makeEngineProcessGroup;

        return yield* attempt(async (): Promise<T> => {
          activeQuery = query({
            prompt: noPrompt,
            options: {
              pathToClaudeCodeExecutable: executable,
              env: environment,
              cwd,
              abortController: controller,
              persistSession: false,
              settingSources: [],
              settings: { disableAllHooks: true },
              strictMcpConfig: true,
              mcpServers: {},
              tools: [],
              spawnClaudeCodeProcess: ({ command, args, cwd: childCwd, env }) => {
                const engine = processes.spawn({
                  command,
                  args,
                  cwd: childCwd,
                  environment: env,
                  stripGitEnvironment: false,
                });

                exits.push(engine.exit);

                return engine.child;
              },
            },
          });

          return Promise.race([read(activeQuery), interrupted]);
        }).pipe(
          Effect.catch(() => Effect.succeed(fallback)),
          Effect.ensuring(
            Effect.gen(function* () {
              clearTimeout(timer);
              signal.removeEventListener("abort", abort);
              controller.signal.removeEventListener("abort", rejectInterrupted);
              held.resolve();
              yield* processes.terminate.pipe(
                Effect.ensuring(
                  attempt(async () => {
                    controller.abort();
                    activeQuery?.close();

                    if (activeQuery) await activeQuery.return();
                  }).pipe(
                    Effect.andThen(Effect.suspend(() => Effect.all(exits, { discard: true }))),
                    Effect.orDie,
                  ),
                ),
                Effect.orDie,
              );
            }),
          ),
        );
      }),
    ),
  );
}
