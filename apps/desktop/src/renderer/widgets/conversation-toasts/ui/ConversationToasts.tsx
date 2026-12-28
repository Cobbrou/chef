import type { ConnectionLoss } from "@chef/client-runtime/thread-projection";
import { ComposerToast, ComposerToasts } from "@chef/ui/components/composer";
import { Spinner } from "@chef/ui/components/spinner";
import { type ReactNode, useEffect, useState } from "react";

import { useDesktopState } from "../../../shared/api";
import { ConnectionLostToast } from "./ConnectionLostToast";

export function ConversationToasts({
  threadId,
  connectionLoss,
  onContinue,
  onDismissed,
  children,
}: {
  threadId: string;
  connectionLoss: ConnectionLoss | null;
  onContinue: () => Promise<void>;
  onDismissed: () => void;
  children?: ReactNode;
}) {
  const { view, connectionLost } = useDesktopState();
  const compacting =
    !connectionLost &&
    view.status === "ready" &&
    view.snapshot.compactingThreadIds?.includes(threadId);

  const [dismissedThreadId, setDismissedThreadId] = useState<string>();

  useEffect(() => {
    if (!compacting) setDismissedThreadId(undefined);
  }, [compacting]);

  return (
    <ComposerToasts key={threadId} className="mx-6 not-empty:mt-1.5">
      {connectionLoss && (
        <ConnectionLostToast
          key="connection-lost"
          loss={connectionLoss}
          disabled={connectionLost}
          onContinue={onContinue}
        />
      )}
      {compacting && dismissedThreadId !== threadId && (
        <ComposerToast
          key="compaction"
          icon={<Spinner role={undefined} aria-label={undefined} />}
          title="Compacting the conversation…"
          onDismiss={() => {
            setDismissedThreadId(threadId);
            onDismissed();
          }}
        />
      )}
      {children}
    </ComposerToasts>
  );
}
