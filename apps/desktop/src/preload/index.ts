import { contextBridge, ipcRenderer } from "electron";
import type { Command, Snapshot } from "@chef/protocol";

type ConnectionState = { connected: boolean };

contextBridge.exposeInMainWorld("chef", {
  request: (command: Command): Promise<Snapshot> => ipcRenderer.invoke("chef:command", command),
  onSnapshotChange: (listener: (snapshot: Snapshot) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: Snapshot) => listener(snapshot);
    ipcRenderer.on("chef:snapshot-changed", handler);
    return () => ipcRenderer.removeListener("chef:snapshot-changed", handler);
  },
  onConnectionChange: (listener: (state: ConnectionState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: ConnectionState) => listener(state);
    ipcRenderer.on("chef:connection-changed", handler);
    return () => ipcRenderer.removeListener("chef:connection-changed", handler);
  },
});
