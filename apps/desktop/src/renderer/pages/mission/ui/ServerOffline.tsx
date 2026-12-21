import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";
import { useState } from "react";
import { toast } from "sonner";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";

export function ServerOffline() {
  const { server } = useDesktopState();
  const [retrying, setRetrying] = useState(false);

  if (!server || server.status === "connected") return null;
  const connecting = server.status === "connecting";

  return (
    <Alert role="status" className="mb-2">
      <AlertTitle>
        {connecting ? `Connecting to ${server.name}…` : `${server.name} is offline`}
      </AlertTitle>
      <AlertDescription>
        {server.detail ??
          "The mission keeps running there. Its latest state appears once Chef reconnects."}
      </AlertDescription>
      <AlertAction>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={retrying || connecting}
          onClick={() => {
            setRetrying(true);
            void desktop
              .retryServer(server.id)
              .catch((cause: unknown) => toast.error(userMessage(cause)))
              .finally(() => setRetrying(false));
          }}
        >
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}
