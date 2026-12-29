import { useState, type ReactNode } from "react";

import { userMessage } from "../../../shared/api";
import { WriteBoxView } from "./WriteBoxView";

export function WriteBox({
  label,
  placeholder,
  initialBody = "",
  sendLabel,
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
  failure: string;
  autoFocus?: boolean;
  children?: ReactNode;
  onSend(body: string): Promise<void> | void;
  onCancel?(): void;
}) {
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function send() {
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
    <WriteBoxView
      label={label}
      placeholder={placeholder}
      body={body}
      sendLabel={sendLabel}
      busy={busy}
      error={error}
      autoFocus={autoFocus}
      onBodyChange={setBody}
      onSend={() => void send()}
      onCancel={onCancel}
    >
      {children}
    </WriteBoxView>
  );
}
