import type { Mission, Project } from "@chef/domain";
import { ThinkingShimmer } from "@chef/ui/agentui/thinking-shimmer";
import { Button } from "@chef/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@chef/ui/components/empty";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Spinner } from "@chef/ui/components/spinner";
import { IconFile } from "@pixilui/icons/react/file";
import { IconFolderOpen } from "@pixilui/icons/react/folder-open";
import { IconForward } from "@pixilui/icons/react/forward";
import { IconKnowledge } from "@pixilui/icons/react/knowledge";
import { IconRegenerate } from "@pixilui/icons/react/regenerate";
import { Fragment, useRef, useState, type KeyboardEvent } from "react";

import { fileKey, useFileEdits } from "../model/file-edits";
import { useFileTree, type FileExplorer, type TreeRow } from "../model/file-explorer";

export function MissionFiles({
  mission,
  project,
  explorer,
}: {
  mission: Mission;
  project: Project | null;
  explorer: FileExplorer;
}) {
  const { repositoryId } = explorer;
  const repositoryName = (id: string) =>
    project?.repositories.find((repository) => repository.id === id)?.name ??
    "Repository unavailable";

  if (repositoryId === undefined)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No files yet</EmptyTitle>
          <EmptyDescription>
            This mission has no prepared workspace. Files need a Repository workspace.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  return (
    <section aria-label="File explorer" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex min-h-10 shrink-0 items-center justify-between gap-2 px-3">
        {mission.workspaces.length > 1 ? (
          <Select
            value={repositoryId}
            onValueChange={(value: string | null) => {
              if (value !== null) explorer.selectRepository(value);
            }}
            items={mission.workspaces.map((workspace) => ({
              value: workspace.repositoryId,
              label: repositoryName(workspace.repositoryId),
            }))}
          >
            <SelectTrigger size="sm" aria-label="Workspace for Files">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {mission.workspaces.map((workspace) => (
                <SelectItem key={workspace.repositoryId} value={workspace.repositoryId}>
                  {repositoryName(workspace.repositoryId)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <h2 className="truncate text-sm font-medium">{repositoryName(repositoryId)}</h2>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Refresh files"
          title="Refresh files"
          onClick={explorer.refresh}
        >
          <IconRegenerate aria-hidden="true" />
        </Button>
      </header>
      <FileTree
        key={repositoryId}
        missionId={mission.id}
        repositoryId={repositoryId}
        label={`${repositoryName(repositoryId)} files`}
        explorer={explorer}
      />
    </section>
  );
}

function FileTree({
  missionId,
  repositoryId,
  label,
  explorer,
}: {
  missionId: string;
  repositoryId: string;
  label: string;
  explorer: FileExplorer;
}) {
  const { expanded, version } = explorer;
  const { rows, root } = useFileTree({ missionId, repositoryId, expanded, version });
  const edits = useFileEdits((state) => state.edits);
  const opened = explorer.opened?.repositoryId === repositoryId ? explorer.opened.path : null;
  const [active, setActive] = useState(opened);
  const elements = useRef(new Map<string, HTMLElement>());
  const tabStop = rows.some((row) => row.path === active) ? active : rows[0]?.path;

  function focusRow(row: TreeRow | undefined) {
    if (!row) return;
    setActive(row.path);
    elements.current.get(row.path)?.focus();
  }

  function activate(row: TreeRow) {
    setActive(row.path);

    if (row.kind === "folder") explorer.setExpanded(row.path, !row.expanded);
    else explorer.open({ repositoryId, path: row.path });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const index = rows.findIndex((row) => row.path === tabStop);
    const row = rows[index];

    if (!row) return;

    if (event.key === "ArrowDown") focusRow(rows[index + 1]);
    else if (event.key === "ArrowUp") focusRow(rows[index - 1]);
    else if (event.key === "Home") focusRow(rows[0]);
    else if (event.key === "End") focusRow(rows.at(-1));
    else if (event.key === "ArrowRight") {
      if (row.kind === "folder" && !row.expanded) explorer.setExpanded(row.path, true);
      else if (rows[index + 1]?.parent === row.path) focusRow(rows[index + 1]);
    } else if (event.key === "ArrowLeft") {
      if (row.expanded) explorer.setExpanded(row.path, false);
      else focusRow(rows.find((item) => item.path === row.parent));
    } else if (event.key === "Enter" || event.key === " ") activate(row);
    else if (event.key.length === 1) {
      const letter = event.key.toLowerCase();

      focusRow(
        [...rows.slice(index + 1), ...rows.slice(0, index)].find((item) =>
          item.name.toLowerCase().startsWith(letter),
        ),
      );
    } else return;

    event.preventDefault();
  }

  if (!root)
    return (
      <p role="status" className="px-3 py-2 text-sm">
        <ThinkingShimmer>Loading files…</ThinkingShimmer>
      </p>
    );

  if (root.status === "error")
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Couldn't list the files</EmptyTitle>
          <EmptyDescription role="alert">{root.message}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" variant="outline" size="sm" onClick={explorer.refresh}>
            Try again
          </Button>
        </EmptyContent>
      </Empty>
    );

  if (rows.length === 0)
    return <p className="px-3 py-2 text-sm text-muted-foreground">This workspace is empty.</p>;

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div role="tree" aria-label={label} onKeyDown={onKeyDown} className="px-1.5 pb-2">
        {rows.map((row) => {
          const unsaved = edits[fileKey({ missionId, repositoryId, path: row.path })] !== undefined;

          return (
            <Fragment key={row.path}>
              <div
                ref={(element) => {
                  if (element) elements.current.set(row.path, element);
                  else elements.current.delete(row.path);
                }}
                role="treeitem"
                aria-label={unsaved ? `${row.name}, unsaved changes` : row.name}
                aria-level={row.level}
                aria-posinset={row.position}
                aria-setsize={row.siblings}
                aria-expanded={row.kind === "folder" ? row.expanded : undefined}
                aria-selected={row.path === opened}
                aria-busy={row.loading}
                tabIndex={row.path === tabStop ? 0 : -1}
                title={row.path}
                onClick={() => activate(row)}
                onFocus={() => setActive(row.path)}
                className="flex h-7 min-w-0 cursor-default items-center gap-1.5 rounded-md px-1.5 text-sm outline-none select-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-selected:bg-active"
              >
                <Indent level={row.level} />
                <span className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground">
                  {row.loading ? (
                    <Spinner aria-hidden="true" />
                  ) : row.kind === "folder" ? (
                    <IconForward aria-hidden="true" className="size-3.5" />
                  ) : null}
                </span>
                <RowIcon row={row} />
                <span className="min-w-0 truncate">{row.name}</span>
                {unsaved && (
                  <span
                    aria-hidden="true"
                    title="Unsaved changes"
                    className="mr-1 ml-auto size-1.5 shrink-0 rounded-full bg-foreground"
                  />
                )}
              </div>
              {row.note !== undefined && (
                <p className="flex min-h-7 min-w-0 items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
                  <Indent level={row.level + 1} />
                  <span className="size-3.5 shrink-0" />
                  <span className="min-w-0">{row.note}</span>
                </p>
              )}
            </Fragment>
          );
        })}
      </div>
    </ScrollArea>
  );
}

function RowIcon({ row }: { row: TreeRow }) {
  const Icon = row.kind === "file" ? IconFile : row.expanded ? IconFolderOpen : IconKnowledge;

  return <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}

function Indent({ level }: { level: number }) {
  return Array.from({ length: level - 1 }, (_, depth) => (
    <span key={depth} aria-hidden="true" className="ml-1.5 w-1.5 shrink-0 self-stretch border-l" />
  ));
}
