import type { Api, Model, SimpleStreamOptions, TranscriptContext } from "@earendil-works/pi-ai";
import { googleGenerativeAIApi } from "@earendil-works/pi-ai/compat";

import { antigravityFetch } from "./request";

export const streamAntigravity = (
  model: Model<Api>,
  context: TranscriptContext,
  options?: SimpleStreamOptions,
) =>
  googleGenerativeAIApi().streamSimple({ ...model, api: "google-generative-ai" }, context, {
    ...options,
    fetch: antigravityFetch(model, options),
  });
