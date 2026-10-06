import { defineConfig } from "oxlint";
import { oxslop } from "oxslop/config";

const recommended = oxslop({ effect: false });
const effect = oxslop({ core: false, style: false, testing: false, effect: true });

const designSystem = {
  // Consumers place primitives (margin, width, flex); size, spacing, shape and type come from variants.
  "shadcn/no-restyle": [
    "error",
    {
      allow: ["layout"],
      contracts: [{ pattern: "^Input$", allow: ["layout"], deny: ["h-*", "min-h-*", "size-*"] }],
    },
  ],
  "shadcn/no-arbitrary-values": "error",
  "shadcn/no-raw-colors": "error",
  "shadcn/no-inline-styles": "error",
  "shadcn/no-unknown-classes": "error",
};

export default defineConfig({
  jsPlugins: ["@shadcn/lint"],
  extends: [recommended],
  rules: designSystem,
  settings: {
    shadcn: {
      ui: "@chef/ui/components",
    },
  },
  ignorePatterns: [
    "**/out/**",
    "**/storybook-static/**",
    "**/test-results/**",
    "**/playwright-report/**",
  ],
  overrides: [
    {
      files: [
        "apps/daemon/**",
        "packages/domain/**",
        "packages/protocol/**",
        "packages/database/**",
      ],
      rules: effect.rules,
    },
    {
      // Feature-Sliced Design exposes each slice through a re-export-only public API.
      files: ["apps/desktop/src/renderer/**/index.ts"],
      rules: { "oxslop/no-reexport-only-modules": "off" },
    },
    {
      // Published registry sources retain their upstream styling and implementation.
      files: ["packages/ui/src/components/ui/**", "packages/ui/src/components/agentui/**"],
      rules: Object.fromEntries(
        Object.keys({ ...recommended.rules, ...designSystem }).map((rule) => [rule, "off"]),
      ),
    },
  ],
});
