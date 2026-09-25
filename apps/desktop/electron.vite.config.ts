import path from "node:path";

import { defineConfig } from "electron-vite";

import renderer from "./vite.renderer.config";

export default defineConfig({
  main: {
    build: {
      outDir: "dist/main",
      rollupOptions: {
        // Keep ws's optional native requires inside its own try/catch.
        external: ["bufferutil", "utf-8-validate"],
      },
    },
  },
  preload: {
    build: {
      outDir: "dist/preload",
    },
  },
  renderer: {
    ...renderer,
    root: __dirname,
    build: {
      outDir: "dist/renderer",
      rollupOptions: {
        input: path.resolve(__dirname, "index.html"),
      },
    },
  },
});
