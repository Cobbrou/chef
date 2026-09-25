import { decodeResponse, Snapshot, type Command, type CreateProjectCommand, type ForgePage, type ForgeQuery, type Reply, type RequestField, type SnapshotCommand } from "@chef/protocol";
import type { LocalTool } from "@chef/domain";
import { Schema } from "effect";
export { DesktopStateContext, useDesktopState, type DesktopView } from "./state";

export type ConnectionState = { connected: boolean };

export class RequestError extends Error {
  constructor(message: string, readonly field?: RequestField) { super(message); }
}

declare global {
  interface Window {
    chef: {
      request(command: Command): Promise<Reply>;
      chooseDirectory(): Promise<string | null>;
      onSnapshotChange(listener: (snapshot: Snapshot) => void): () => void;
      onConnectionChange(listener: (state: ConnectionState) => void): () => void;
    };
  }
}

async function send(command: Command): Promise<Reply> {
  const response = decodeResponse(await window.chef.request(command));
  if (response.type === "error") throw new RequestError(response.message, response.field);
  if (response.type === "snapshot-changed") throw new Error("Réponse inattendue du service local");
  return response;
}

export const desktop = {
  request: async (command: SnapshotCommand): Promise<Snapshot> => {
    const response = await send(command);
    if (response.type !== "snapshot") throw new Error("Réponse inattendue du service local");
    return response.snapshot;
  },
  createProject: async (command: CreateProjectCommand): Promise<{ projectId: string; snapshot: Snapshot }> => {
    const response = await send(command);
    if (response.type !== "project-created") throw new Error("Réponse inattendue du service local");
    return response;
  },
  tools: async (): Promise<ReadonlyArray<LocalTool>> => {
    const response = await send({ type: "tools" });
    if (response.type !== "tools") throw new Error("Réponse inattendue du service local");
    return response.tools;
  },
  forgeRepositories: async (query: ForgeQuery): Promise<ForgePage> => {
    const response = await send({ type: "forge-repositories", query });
    if (response.type !== "forge-repositories") throw new Error("Réponse inattendue du service local");
    return response.page;
  },
  chooseDirectory: async (): Promise<string | null> => Schema.decodeUnknownSync(Schema.NullOr(Schema.String))(await window.chef.chooseDirectory()),
  onSnapshotChange: (listener: (snapshot: Snapshot) => void): (() => void) =>
    window.chef.onSnapshotChange((snapshot) => listener(Schema.decodeUnknownSync(Snapshot)(snapshot))),
  onConnectionChange: window.chef.onConnectionChange,
};

export function userMessage(error: unknown): string {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, "") : "La demande a échoué. Réessayez.";
}
