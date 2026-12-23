import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { login, refresh, requestKey } from "./auth";
import { pickerModels } from "./models";
import { streamAntigravity } from "./stream";

export default function antigravity(pi: ExtensionAPI): void {
  pi.registerProvider("antigravity", {
    name: "Antigravity",
    baseUrl: "https://daily-cloudcode-pa.googleapis.com",
    api: "google-generative-ai",
    models: pickerModels(),
    oauth: {
      name: "Google account (Antigravity)",
      isSubscription: true,
      login,
      refreshToken: refresh,
      getApiKey: requestKey,
    },
    streamSimple: streamAntigravity,
  });
}
