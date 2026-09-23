import { contextBridge, ipcRenderer } from "electron";
import type { Snapshot } from "@chef/protocol";

type ConnectionState = { connected: boolean };

contextBridge.exposeInMainWorld("chef", {
  snapshot: (): Promise<Snapshot> => ipcRenderer.invoke("chef:snapshot"),
  onConnectionChange: (listener: (state: ConnectionState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: ConnectionState) => listener(state);
    ipcRenderer.on("chef:connection-changed", handler);
    return () => ipcRenderer.removeListener("chef:connection-changed", handler);
  },
});
