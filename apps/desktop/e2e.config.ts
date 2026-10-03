import { anthropic } from "@ai-sdk/anthropic";
import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

import { chefDesktop } from "./e2e/chef-desktop";

export default {
  projectId: "chef-desktop",
  // Playwright owns tests/*.e2e.ts; e2e suites live beside it under e2e/.
  tests: "e2e/**/*.e2e.ts",
  agents: {
    default: {
      model: anthropic("claude-sonnet-5-5"),
      system:
        "You are testing Chef, a desktop app. Verify every outcome on screen before finishing.",
    },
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
