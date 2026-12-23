import type { Mission, WorkspaceDirectoryEntry } from "@chef/domain";
import { useEffect, useMemo, useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

export type OpenFile = { repositoryId: string; path: string };

export type FileExplorer = {
  repositoryId: string | undefined;
  selectRepository(repositoryId: string): void;
  expanded: ReadonlySet<string>;
  setExpanded(path: string, expanded: boolean): void;
  opened: OpenFile | null;
  open(file: OpenFile): void;
  close(): void;
  version: string;
  refresh(): void;
  saves: number;
  saved(): void;
};

const nothingExpanded: ReadonlySet<string> = new Set();

export function useFileExplorer(mission: Mission, revision: string): FileExplorer {
  const [chosen, setChosen] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Readonly<Record<string, ReadonlySet<string>>>>({});
  const [opened, setOpened] = useState<OpenFile | null>(null);
  const [refreshes, setRefreshes] = useState(0);
  const [saves, setSaves] = useState(0);
  const owned = (repositoryId: string | undefined) =>
    mission.workspaces.some((workspace) => workspace.repositoryId === repositoryId);

  const repositoryId =
    chosen !== null && owned(chosen) ? chosen : mission.workspaces[0]?.repositoryId;

  useEffect(() => {
    const refresh = () => setRefreshes((value) => value + 1);

    window.addEventListener("focus", refresh);

    return () => window.removeEventListener("focus", refresh);
  }, []);

  return {
    repositoryId,
    selectRepository: setChosen,
    expanded: (repositoryId !== undefined && expanded[repositoryId]) || nothingExpanded,
    setExpanded: (path, open) => {
      if (repositoryId === undefined) return;
      setExpanded((current) => {
        const next = new Set(current[repositoryId]);

        if (open) next.add(path);
        else next.delete(path);

        return { ...current, [repositoryId]: next };
      });
    },
    opened: opened && owned(opened.repositoryId) ? opened : null,
    open: setOpened,
    close: () => setOpened(null),
    version: `${revision}#${refreshes}#${saves}`,
    refresh: () => setRefreshes((value) => value + 1),
    saves,
    saved: () => setSaves((value) => value + 1),
  };
}

type Listing =
  | { status: "ready"; entries: ReadonlyArray<WorkspaceDirectoryEntry> }
  | { status: "error"; message: string };

export type TreeRow = {
  path: string;
  name: string;
  kind: WorkspaceDirectoryEntry["kind"];
  parent: string;
  level: number;
  position: number;
  siblings: number;
  expanded: boolean;
  loading: boolean;
  note: string | undefined;
};

function visibleTree(
  listings: ReadonlyMap<string, Listing>,
  expanded: ReadonlySet<string>,
): { rows: TreeRow[]; folders: string[] } {
  const rows: TreeRow[] = [];
  const folders: string[] = [];

  const visit = (folder: string, level: number) => {
    folders.push(folder);
    const listing = listings.get(folder);

    if (listing?.status !== "ready") return;

    listing.entries.forEach(({ name, kind }, index) => {
      const path = folder ? `${folder}/${name}` : name;
      const open = kind === "folder" && expanded.has(path);
      const inside = open ? listings.get(path) : undefined;

      rows.push({
        path,
        name,
        kind,
        parent: folder,
        level,
        position: index + 1,
        siblings: listing.entries.length,
        expanded: open,
        loading: open && inside === undefined,
        note:
          inside?.status === "error"
            ? inside.message
            : inside?.entries.length === 0
              ? "Empty folder"
              : undefined,
      });

      if (open) visit(path, level + 1);
    });
  };

  visit("", 1);

  return { rows, folders };
}

export function useFileTree({
  missionId,
  repositoryId,
  expanded,
  version,
}: {
  missionId: string;
  repositoryId: string;
  expanded: ReadonlySet<string>;
  version: string;
}): { rows: ReadonlyArray<TreeRow>; root: Listing | undefined } {
  const [listings, setListings] = useState<ReadonlyMap<string, Listing>>(new Map());
  const requested = useRef(new Map<string, string>());
  const { rows, folders } = useMemo(() => visibleTree(listings, expanded), [listings, expanded]);

  useEffect(() => {
    const visible = new Set(folders);

    for (const folder of requested.current.keys())
      if (!visible.has(folder)) requested.current.delete(folder);

    for (const folder of folders) {
      if (requested.current.get(folder) === version) continue;
      requested.current.set(folder, version);

      const receive = (listing: Listing) => {
        if (requested.current.get(folder) !== version) return;
        setListings((current) => new Map(current).set(folder, listing));
      };

      void desktop.workspaceDirectory(missionId, repositoryId, folder).then(
        (entries) => receive({ status: "ready", entries }),
        (cause) => receive({ status: "error", message: userMessage(cause) }),
      );
    }
  }, [missionId, repositoryId, folders, version]);

  return { rows, root: listings.get("") };
}
