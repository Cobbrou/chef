import type { WritePullRequestCommand } from "@chef/protocol";
import { useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";

type Text = { title: string; body: string };

export function useWrittenDescription(apply: (text: Text) => void) {
  const [writing, setWriting] = useState(false);
  const [previous, setPrevious] = useState<Text>();
  const [error, setError] = useState<string>();
  const request = useRef<string>(undefined);

  async function write(command: Omit<WritePullRequestCommand, "type" | "requestId">) {
    const requestId = crypto.randomUUID();
    request.current = requestId;
    setWriting(true);
    setError(undefined);

    try {
      const written = await desktop.writePullRequest({
        type: "write-pull-request",
        requestId,
        ...command,
      });

      if (request.current !== requestId) return;
      setPrevious({ title: command.title, body: command.body });
      apply(written);
    } catch (failure) {
      if (request.current === requestId) setError(userMessage(failure));
    } finally {
      if (request.current === requestId) {
        request.current = undefined;
        setWriting(false);
      }
    }
  }

  function cancel() {
    const requestId = request.current;

    if (!requestId) return;
    request.current = undefined;
    setWriting(false);
    void desktop.cancelPullRequestText(requestId).catch(() => undefined);
  }

  function undo() {
    if (!previous) return;
    apply(previous);
    setPrevious(undefined);
  }

  return { writing, error, canUndo: previous !== undefined, write, cancel, undo };
}
