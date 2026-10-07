import { defineConfig } from "oxfmt";
import { oxfmt } from "oxslop/oxfmt";

export default defineConfig({
  ...oxfmt({
    ignorePatterns: ["packages/ui/src/components/ui/**", "**/out/**", "**/storybook-static/**"],
  }),
});
