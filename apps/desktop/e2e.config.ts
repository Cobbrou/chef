import { openai } from "@ai-sdk/openai";
import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";
import { chatgpt } from "e2e/oauth/chatgpt";

import { chefDesktop } from "./e2e/chef-desktop";
import { jevJudge } from "./e2e/jev-judge";

export default {
  projectId: "chef-desktop",
  // Playwright owns tests/*.e2e.ts; e2e suites live beside it under e2e/.
  tests: "e2e/**/*.e2e.ts",
  agents: {
    default: {
      // CI uses an API key; locally, `e2e login openai` lends the ChatGPT subscription.
      model: process.env.OPENAI_API_KEY ? openai("gpt-6-luna") : chatgpt("gpt-6-luna"),
      system:
        "You are testing Chef, a desktop app. Verify every outcome on screen before finishing.",
    },
    // Pick per call: agent.assert("…", { agent: "jev" }).
    jev: { executor: jevJudge() },
  },
  targets: [
    {
      name: "desktop",
      // The packaged window keeps its own size; the engine only drives its renderer.
      engine: web({ browser: chefDesktop(), viewport: null }),
      app: {
        url: "http://127.0.0.1:0",
        identity: "chef-desktop",
        command: { executable: "node", args: ["e2e/serve-renderer.mjs", "{port}"] },
      },
    },
  ],
  reporters: ["list", "junit"],
} satisfies E2EConfig;
