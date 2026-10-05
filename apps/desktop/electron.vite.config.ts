import type { AddressInfo } from "node:net";
import path from "node:path";

import { defineConfig } from "electron-vite";
import type { Plugin } from "vite";

import renderer from "./vite.renderer.config";

// electron-vite builds ELECTRON_RENDERER_URL from `config.server.port` after listening, not from
// the port Vite fell back to. Without this, a second dev run would load the first run's renderer.
const reportListeningPort: Plugin = {
  name: "chef:report-listening-port",
  configureServer(server) {
    server.httpServer?.once("listening", () => {
      // SAFETY: Vite's dev server listens on a TCP port, so the address is never a pipe name.
      const address = server.httpServer?.address() as AddressInfo | null | undefined;

      if (address) server.config.server.port = address.port;
    });
  },
};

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
    plugins: [...(renderer.plugins ?? []), reportListeningPort],
    root: __dirname,
    build: {
      outDir: "dist/renderer",
      rollupOptions: {
        input: path.resolve(__dirname, "index.html"),
      },
    },
  },
});
