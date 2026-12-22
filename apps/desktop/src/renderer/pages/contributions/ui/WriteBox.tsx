import { Button } from "@chef/ui/components/button";
import { Spinner } from "@chef/ui/components/spinner";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { userMessage } from "../../../shared/api";
import { MarkdownEditor } from "../../../shared/ui/markdown-editor";

export function WriteBox({
  label,
  placeholder,
  initialBody = "",
  sendLabel,
  busyLabel,
  failure,
  autoFocus = false,
  children,
  onSend,
  onCancel,
}: {
  label: string;
  placeholder: string;
  initialBody?: string;
  sendLabel: string;
  busyLabel: string;
  failure: string;
  autoFocus?: boolean;
  children?: ReactNode;
  onSend(body: string): Promise<void> | void;
  onCancel?(): void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);

  async function send(event: FormEvent) {
    event.preventDefault();

    if (busy || !body.trim()) return;
    setBusy(true);
    setError(undefined);

    try {
      await onSend(body);
      setBody("");
    } catch (cause) {
      setError(`${failure} ${userMessage(cause)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      aria-label={label}
      className="flex min-w-0 flex-col gap-2"
      onSubmit={(event) => void send(event)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        } else if (event.key === "Escape" && onCancel && !body.trim()) {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border p-2">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <MarkdownEditor
          id={id}
          fieldRef={field}
          label={`${label} editor`}
          placeholder={placeholder}
          compact
          value={body}
          disabled={busy}
          invalid={error !== undefined}
          describedBy={error ? `${id}-error` : undefined}
          onChange={setBody}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 ps-1 text-xs text-muted-foreground">Markdown</span>
          {onCancel && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
          )}
          {children}
          <Button
            type="submit"
            variant={error ? "default" : "secondary"}
            size="sm"
            disabled={busy || !body.trim()}
          >
            {busy && <Spinner data-icon="inline-start" aria-hidden />}
            {busy ? busyLabel : error ? "Try again" : sendLabel}
          </Button>
        </div>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
