import { agentTrace } from "@chef/client-runtime/agent-trace";
import type { PrimaryActivity } from "@chef/client-runtime/thread-projection";
import { useEffect, useState } from "react";

import { ThoughtsSheetView, ThoughtsView, TypingBubbleView } from "./thoughts-view";
import { ThinkingSteps, useTraceLabel } from "./trace";

type Thoughts = ReadonlyArray<PrimaryActivity>;

const pauseBeforeTyping = 500;

export function TypingBubble({
  thoughts,
  name,
  statusMessage,
  onPress,
}: {
  readonly thoughts: Thoughts;
  readonly name: string;
  readonly statusMessage: string | null;
  readonly onPress: () => void;
}) {
  const [waited, setWaited] = useState(false);
  const latest = thoughts.at(-1);
  const current = latest ? agentTrace(latest).current?.title : statusMessage;

  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), pauseBeforeTyping);

    return () => clearTimeout(timer);
  }, []);

  if (!waited && !latest) return null;

  return (
    <TypingBubbleView
      working={`${name} is working${current ? `: ${current}` : ""}`}
      onPress={onPress}
    />
  );
}

function ThoughtsOf({ activity }: { readonly activity: PrimaryActivity }) {
  const view = agentTrace(activity);

  return (
    <ThoughtsView label={useTraceLabel(view)}>
      <ThinkingSteps steps={view.steps} />
    </ThoughtsView>
  );
}

export function ThoughtsSheet({
  open,
  thoughts,
  onClose,
}: {
  readonly open: boolean;
  readonly thoughts: Thoughts;
  readonly onClose: () => void;
}) {
  return (
    <ThoughtsSheetView open={open} onClose={onClose}>
      {thoughts.length > 0
        ? thoughts.map((activity) => <ThoughtsOf key={activity.id} activity={activity} />)
        : null}
    </ThoughtsSheetView>
  );
}
