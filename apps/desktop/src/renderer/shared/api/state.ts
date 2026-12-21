import type { Snapshot } from "@chef/protocol";
import { createContext, useContext } from "react";

import type { ServerInfo } from "./servers";

export type DesktopView =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; snapshot: Snapshot };

export type ServerView = { readonly info: ServerInfo; readonly snapshot: Snapshot | null };

export type DesktopState = {
  view: DesktopView;
  connectionLost: boolean;
  refresh(): Promise<void>;
  servers: ReadonlyArray<ServerView>;
  server: ServerInfo | null;
};

export const DesktopStateContext = createContext<DesktopState | null>(null);

export function useDesktopState() {
  const state = useContext(DesktopStateContext);

  if (!state) throw new Error("Desktop state is unavailable outside the application layout");
  return state;
}

export function useBusyMissionIds(): ReadonlySet<string> {
  const { view } = useDesktopState();

  return new Set(
    view.status === "ready"
      ? [
          ...view.snapshot.activity.map((entry) => entry.missionId),
          ...view.snapshot.sessions.flatMap((session) =>
            session.kind === "terminal" && session.status === "running" ? [session.missionId] : [],
          ),
        ]
      : [],
  );
}
