import type { ForgeConfig } from "@electron-forge/shared-types";
import { VitePlugin } from "@electron-forge/plugin-vite";
import path from "node:path";

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    // Keep the daemon outside app.asar; its package metadata preserves ESM
    // semantics for the bundled index.js when Node loads it from Resources.
    extraResource: [
      path.resolve(__dirname, "../daemon/dist"),
      path.resolve(__dirname, "../daemon/package.json"),
    ],
  },
  plugins: [
    new VitePlugin({
      build: [
        { entry: "src/main/index.ts", config: "vite.main.config.ts", target: "main" },
        { entry: "src/preload/index.ts", config: "vite.preload.config.ts", target: "preload" },
      ],
      renderer: [{ name: "main_window", config: "vite.renderer.config.ts" }],
    }),
  ],
};

export default config;
