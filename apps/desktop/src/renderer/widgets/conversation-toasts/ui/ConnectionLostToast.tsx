import type { ConnectionLoss } from "@chef/client-runtime/thread-projection";
import { Button } from "@chef/ui/components/button";
import { ComposerToast } from "@chef/ui/components/composer";
import { Spinner } from "@chef/ui/components/spinner";
import { IconWarning } from "@pixilui/icons/react/warning";
import { useState } from "react";

import { userMessage } from "../../../shared/api";

export function ConnectionLostToast({
  loss,
  disabled,
  onContinue,
}: {
  loss: ConnectionLoss;
  disabled: boolean;
  onContinue: () => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  async function resume() {
    setSending(true);
    setError(undefined);

    try {
      await onContinue();
    } catch (failure) {
      setError(userMessage(failure));
    } finally {
      setSending(false);
    }
  }

  if (loss.resuming)
    return (
      <ComposerToast
        icon={<Spinner role={undefined} aria-label={undefined} />}
        title="Reconnecting to the model provider…"
      />
    );

  return (
    <ComposerToast
      icon={<IconWarning />}
      title="The connection to the model provider was lost"
      action={
        <Button
          type="button"
          size="sm"
          disabled={disabled || sending}
          onClick={() => void resume()}
        >
          {sending && <Spinner data-icon="inline-start" aria-hidden />}
          Continue
        </Button>
      }
    >
      {loss.message && (
        <p className="line-clamp-3 pl-6 text-xs break-words text-muted-foreground">
          {loss.message}
        </p>
      )}
      {error && (
        <p role="alert" className="pl-6 text-xs text-destructive">
          {error}
        </p>
      )}
    </ComposerToast>
  );
}
