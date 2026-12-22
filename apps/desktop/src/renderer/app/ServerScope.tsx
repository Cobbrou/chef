import { type ReactNode, useMemo } from "react";

import {
  DesktopStateContext,
  type DesktopState,
  desktop,
  localServerId,
  serverOf,
  type ServerView,
  useDesktopState,
} from "../shared/api";

export function scopedState(state: DesktopState, server: ServerView): DesktopState {
  return {
    ...state,
    view: server.snapshot ? { status: "ready", snapshot: server.snapshot } : { status: "loading" },
    connectionLost: server.info.status !== "connected",
    refresh: () => desktop.retryServer(server.info.id),
    server: server.info,
  };
}

export function useServerOf(id: string): ServerView | null | undefined {
  const { servers } = useDesktopState();
  const serverId = serverOf(id);

  return serverId === localServerId ? null : servers.find((server) => server.info.id === serverId);
}

export function ServerScope({ server, children }: { server: ServerView; children: ReactNode }) {
  const state = useDesktopState();
  const scoped = useMemo(() => scopedState(state, server), [state, server]);

  return <DesktopStateContext.Provider value={scoped}>{children}</DesktopStateContext.Provider>;
}

export function InServer({ id, children }: { id: string; children: ReactNode }) {
  const server = useServerOf(id);

  return server ? <ServerScope server={server}>{children}</ServerScope> : children;
}

export function listedServers(servers: ReadonlyArray<ServerView>): ReadonlyArray<ServerView> {
  return servers.filter(
    (server) =>
      server.snapshot !== null &&
      (server.info.status === "connected" ||
        server.info.status === "connecting" ||
        server.info.status === "offline"),
  );
}
