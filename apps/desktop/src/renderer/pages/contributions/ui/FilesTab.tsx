import { forgeCopy } from "@chef/client-runtime/forge-copy";
import type { ForgeItemFile, ForgeItemTarget } from "@chef/domain";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { isOpenFinding } from "../lib/ai-review";
import { useWide } from "../lib/use-wide";
import { useReviewDrafts } from "../model/review-drafts";
import { useItemFiles } from "../model/use-item-files";
import { useViewedFiles } from "../model/use-viewed-files";
import { FileSection } from "./FileSection";
import { ChangedFileView, FilesTabView } from "./FilesTabView";
import { useItem, type PullRequestDetail } from "./item-context";

const listFrom = 760;
const splitFrom = 900;

export function FilesTab({
  target,
  pullRequest,
}: {
  target: ForgeItemTarget;
  pullRequest: PullRequestDetail;
}) {
  const { itemId, detail, aiReviews, shownFile } = useItem();
  const id = useId();
  const [host, listed] = useWide<HTMLDivElement>(listFrom);
  const [diffs, split] = useWide<HTMLDivElement>(splitFrom);
  const { load, retry } = useItemFiles(target, pullRequest.headCommit);
  const { viewed, setFileViewed } = useViewedFiles(itemId, pullRequest.headCommit);
  const drafts = useReviewDrafts(itemId);
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [current, setCurrent] = useState<string>();
  const jumped = useRef<typeof shownFile>(undefined);
  const { files } = load;
  const { timeline, provider, url } = detail;
  const { name } = forgeCopy(provider);

  const review = aiReviews.reviews.find(({ status }) => status === "completed");
  const shownReview = review?.headCommit === pullRequest.headCommit ? review : undefined;

  const byFile = useMemo(() => {
    const threads = timeline.filter((entry) => entry.type === "thread");

    return new Map(
      files?.map((file) => [
        file.path,
        {
          threads: threads.filter(
            ({ path, side }) =>
              path === file.path || (side === "old" && path !== null && path === file.originalPath),
          ),
          drafts: drafts.filter((draft) => draft.path === file.path),
          findings: (shownReview?.findings ?? []).filter(
            (finding) => finding.path === file.path && isOpenFinding(finding),
          ),
        },
      ]),
    );
  }, [files, timeline, drafts, shownReview]);

  const sectionId = useCallback((index: number) => `${id}-file-${index}`, [id]);
  const isOpen = (path: string) => toggled.get(path) ?? !viewed.has(path);

  const toggle = useCallback((path: string, open: boolean) => {
    setToggled((previous) => new Map(previous).set(path, open));
  }, []);

  function markViewed(path: string, seen: boolean) {
    setFileViewed(path, seen);
    toggle(path, !seen);
  }

  const show = useCallback(
    (file: ForgeItemFile, index: number) => {
      setCurrent(file.path);
      toggle(file.path, true);
      requestAnimationFrame(() => {
        const section = document.getElementById(sectionId(index));

        section?.scrollIntoView({ block: "start" });
        section?.querySelector<HTMLElement>("[data-file-toggle]")?.focus({ preventScroll: true });
      });
    },
    [sectionId, toggle],
  );

  useEffect(() => {
    if (!files || jumped.current === shownFile) return;
    jumped.current = shownFile;
    const index = files.findIndex(({ path }) => path === shownFile?.path);
    const file = files[index];

    if (file) show(file, index);
  }, [files, shownFile, show]);

  const seen = files?.filter((file) => viewed.has(file.path)).length ?? 0;

  return (
    <FilesTabView
      ref={host}
      sectionsRef={diffs}
      busy={load.loading}
      seen={seen}
      total={files?.length}
      error={load.error}
      truncated={load.truncated}
      url={url}
      forgeName={name}
      onRetry={retry}
      changedFiles={
        listed &&
        files?.map((file, index) => (
          <ChangedFileView
            key={file.path}
            path={file.path}
            additions={file.additions}
            deletions={file.deletions}
            current={current === file.path}
            viewed={viewed.has(file.path)}
            onShow={() => show(file, index)}
          />
        ))
      }
    >
      {files?.map((file, index) => (
        <FileSection
          key={file.path}
          id={sectionId(index)}
          file={file}
          open={isOpen(file.path)}
          viewed={viewed.has(file.path)}
          split={split}
          threads={byFile.get(file.path)?.threads ?? []}
          drafts={byFile.get(file.path)?.drafts ?? []}
          findings={byFile.get(file.path)?.findings ?? []}
          reviewId={shownReview?.id}
          pullRequest={pullRequest}
          onOpenChange={(open) => toggle(file.path, open)}
          onViewedChange={(value) => markViewed(file.path, value)}
        />
      ))}
    </FilesTabView>
  );
}
