import { Alert, AlertAction, AlertDescription } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";
import { Skeleton } from "@chef/ui/components/skeleton";
import { WithTooltip } from "@chef/ui/components/tooltip";
import { IconFile } from "@pixilui/icons/react/file";
import type { ReactNode, Ref } from "react";

import { LineCounts } from "./item-parts";

export function ChangedFileView({
  path,
  additions,
  deletions,
  current = false,
  viewed = false,
  onShow,
}: {
  path: string;
  additions: number;
  deletions: number;
  current?: boolean;
  viewed?: boolean;
  onShow(): void;
}) {
  return (
    <li>
      <WithTooltip side="right" label={<span className="min-w-0 wrap-anywhere">{path}</span>}>
        <button
          type="button"
          aria-current={current || undefined}
          className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-start text-body hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=true]:bg-active"
          onClick={onShow}
        >
          <IconFile aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className={`min-w-0 flex-1 truncate ${viewed ? "text-muted-foreground" : ""}`}>
            {path.split("/").at(-1)}
          </span>
          <LineCounts additions={additions} deletions={deletions} />
        </button>
      </WithTooltip>
    </li>
  );
}

export function FilesTabView({
  ref,
  sectionsRef,
  busy,
  seen,
  total,
  error,
  changedFiles,
  truncated = false,
  url,
  forgeName,
  children,
  onRetry,
}: {
  ref?: Ref<HTMLDivElement>;
  sectionsRef?: Ref<HTMLDivElement>;
  busy: boolean;
  seen: number;
  total?: number;
  error?: string;
  changedFiles?: ReactNode;
  truncated?: boolean;
  url: string;
  forgeName: string;
  children?: ReactNode;
  onRetry(): void;
}) {
  const loaded = total !== undefined;

  return (
    <div ref={ref} aria-busy={busy} className="flex min-w-0 items-start gap-5">
      {loaded && changedFiles && (
        <nav
          aria-label="Changed files"
          className="sticky top-4 flex max-h-svh w-58 shrink-0 flex-col gap-2 overflow-y-auto"
        >
          <p aria-hidden="true" className="px-2 text-caption text-muted-foreground tabular-nums">
            {`${seen} of ${total} viewed`}
          </p>
          <ul className="flex flex-col">{changedFiles}</ul>
        </nav>
      )}
      <div ref={sectionsRef} className="flex min-w-0 flex-1 flex-col gap-3">
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>
              {loaded
                ? "Couldn’t refresh the files. Showing the last ones."
                : `Couldn’t load the files. ${error}`}
            </AlertDescription>
            <AlertAction>
              <Button variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </AlertAction>
          </Alert>
        )}
        <p
          role="status"
          className={
            loaded && !changedFiles ? "text-caption text-muted-foreground tabular-nums" : "sr-only"
          }
        >
          {loaded ? `${seen} of ${total} viewed` : busy ? "Loading the files…" : ""}
        </p>
        {!loaded && busy && (
          <>
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </>
        )}
        {total === 0 && <p className="text-body text-muted-foreground">No changed files.</p>}
        {children}
        {truncated && (
          <p className="text-body text-muted-foreground">
            {"Some files aren’t listed here. "}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="weight-semibold text-foreground underline underline-offset-4"
            >
              {`See them all on ${forgeName}`}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
