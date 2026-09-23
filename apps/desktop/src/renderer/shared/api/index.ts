import type { Snapshot } from "@chef/protocol";

export type ConnectionState = { connected: boolean };

declare global {
  interface Window {
    chef: {
      snapshot(): Promise<Snapshot>;
      onConnectionChange(listener: (state: ConnectionState) => void): () => void;
    };
  }
}

export const desktop = window.chef;
