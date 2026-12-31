import { plural } from "@chef/client-runtime/plural";
import { Button } from "@chef/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chef/ui/components/dialog";
import { Label } from "@chef/ui/components/label";
import { Skeleton } from "@chef/ui/components/skeleton";
import { Textarea } from "@chef/ui/components/textarea";
import { useId, type ReactNode } from "react";

import { ResponseMarkdown } from "../../../shared/ui/markdown";

export function PublishAiReviewView({
  noun,
  viewer,
  open,
  children,
  onOpenChange,
}: {
  noun: string;
  viewer: string;
  open: boolean;
  children: ReactNode;
  onOpenChange(open: boolean): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Publish AI review</DialogTitle>
          <DialogDescription>
            {`This is exactly what will appear on the ${noun}, from ${viewer}. It’s sent as a comment: it never approves or blocks merging.`}
          </DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function PublishedCommentView({
  path,
  line,
  body,
}: {
  path: string;
  line: number;
  body: string;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-2 px-4 py-3 text-body">
      <span className="truncate font-mono text-caption text-muted-foreground">
        {`${path}:${line}`}
      </span>
      <ResponseMarkdown text={body} />
    </li>
  );
}

export function PublishFormView({
  body,
  comments,
  forgeName,
  sending,
  error,
  children,
  onBodyChange,
  onPublish,
  onCancel,
}: {
  body: string;
  comments: number;
  forgeName: string;
  sending: boolean;
  error?: string;
  children?: ReactNode;
  onBodyChange(body: string): void;
  onPublish(): void;
  onCancel(): void;
}) {
  const id = useId();

  return (
    <form
      aria-label="Publish AI review"
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onPublish();
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>Message</Label>
        <Textarea
          id={id}
          rows={8}
          value={body}
          disabled={sending}
          onChange={(event) => onBodyChange(event.target.value)}
        />
      </div>
      {comments > 0 && (
        <section aria-label="Line comments" className="flex min-w-0 flex-col gap-2">
          <h3 className="text-body weight-semibold">{plural(comments, "line comment")}</h3>
          <ul className="scroll-fade flex max-h-72 min-w-0 flex-col divide-y overflow-y-auto rounded-container border">
            {children}
          </ul>
        </section>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={sending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!body.trim() && comments === 0} loading={sending}>
          {error ? "Try again" : `Publish to ${forgeName}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ChangedFilesLoadView({ error, onRetry }: { error?: string; onRetry(): void }) {
  return (
    <>
      <p role="status" className="sr-only">
        {error ? "" : "Loading the changed files…"}
      </p>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 text-body">
          <span className="text-destructive">{`Couldn’t load the changed files. ${error}`}</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : (
        <Skeleton className="h-48" />
      )}
    </>
  );
}
