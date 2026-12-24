import { ComposerToast, ComposerToasts } from "@chef/ui/components/composer";
import { Spinner } from "@chef/ui/components/spinner";

import { useDesktopState } from "../../../shared/api";

export function ConversationToasts({ threadId }: { threadId: string }) {
  const { view, connectionLost } = useDesktopState();
  const compacting =
    !connectionLost &&
    view.status === "ready" &&
    view.snapshot.compactingThreadIds?.includes(threadId);

  return (
    <ComposerToasts key={threadId} className="mx-6">
      {compacting && (
        <ComposerToast
          key="compaction"
          icon={<Spinner role={undefined} aria-label={undefined} />}
          title="Compacting the conversation…"
        />
      )}
    </ComposerToasts>
  );
}
