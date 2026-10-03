import { noul, TypeSafeClient } from "@typesafe-ai/sdk";
import type { StepExecutor } from "e2e";

/**
 * Judges `agent.assert` with TypeSafe's Jev: the redacted screen text is the state and the
 * assertion one Noul question. Jev cannot drive the app, so `act` is refused; route those
 * steps to the default agent. Reads `TYPESAFE_API_KEY` on the first judgment.
 */

// Between these bounds Jev is not sure enough either way, which e2e reports as inconclusive.
const holds = 0.8;
const fails = 0.2;

export function jevJudge(): StepExecutor {
  let client: TypeSafeClient | undefined;

  return {
    name: "jev",
    version: "1",
    // Assertions are never cached; `off` keeps a stray act from replaying another agent's trace.
    cache: "off",
    async runStep(ctx) {
      if (ctx.step.kind !== "assert") {
        return {
          status: "blocked",
          errorCode: "AUTOMATION_UNSUPPORTED",
          summary: "Jev only judges agent.assert; run agent.act with the default agent.",
        };
      }

      const screen = await ctx.observe();
      client ??= new TypeSafeClient();
      const startedAt = new Date();
      const { answers, model, usage } = await client.systemOne(
        {
          state: { location: screen.path ?? null, screen: screen.text },
          questions: {
            holds: noul(`Does the screen show that ${ctx.step.instruction}?`, {
              true: "The screen listing states it",
              false: "The screen listing contradicts it, or nothing on it supports it",
            }),
          },
        },
        { signal: ctx.signal },
      );

      ctx.budgets.recordModelCall({
        provider: "typesafe",
        modelId: model,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        startedAt: startedAt.toISOString(),
        durationMs: Date.now() - startedAt.getTime(),
      });

      const probability = answers.holds.noul;
      const evidence = `Jev ${model} put the probability that it holds at ${probability.toFixed(2)}`;

      if (probability >= holds) return { status: "passed", summary: `${evidence}.` };
      if (probability <= fails) return { status: "failed", summary: `${evidence}.` };

      return {
        status: "failed",
        errorCode: "ASSERTION_INCONCLUSIVE",
        summary: `${evidence}, between the ${fails} and ${holds} bounds.`,
      };
    },
  };
}
