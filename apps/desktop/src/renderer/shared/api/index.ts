import { Snapshot, type Command } from "@chef/protocol";
import { Schema } from "effect";

export type ConnectionState = { connected: boolean };

declare global {
  interface Window {
    chef: {
      request(command: Command): Promise<Snapshot>;
      onSnapshotChange(listener: (snapshot: Snapshot) => void): () => void;
      onConnectionChange(listener: (state: ConnectionState) => void): () => void;
    };
  }
}

const decodeSnapshot = Schema.decodeUnknownSync(Snapshot);
export const desktop = {
  request: async (command: Command): Promise<Snapshot> => decodeSnapshot(await window.chef.request(command)),
  onSnapshotChange: (listener: (snapshot: Snapshot) => void): (() => void) =>
    window.chef.onSnapshotChange((snapshot) => listener(decodeSnapshot(snapshot))),
  onConnectionChange: window.chef.onConnectionChange,
};
