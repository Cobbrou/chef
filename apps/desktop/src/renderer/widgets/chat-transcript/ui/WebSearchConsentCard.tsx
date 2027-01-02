import { webSearchProviderAnswer, type WebSearchConsent } from "@chef/domain";
import { useState } from "react";

import { desktop, userMessage } from "../../../shared/api";
import { connectorLogos } from "../../../shared/ui/connector-logos";
import { SearchConnectorView, WebSearchConsentCardView } from "./WebSearchConsentCardView";

export function WebSearchConsentCard({
  missionId,
  threadId,
  approvalId,
  consent: { providers },
  bare,
}: {
  missionId: string | null;
  threadId: string;
  approvalId: string;
  consent: WebSearchConsent;
  bare?: boolean;
}) {
  const [pending, setPending] = useState<string | null>();
  const [error, setError] = useState<string>();
  const busy = pending !== undefined;

  async function respond(provider: string | null) {
    setPending(provider);
    setError(undefined);

    try {
      await desktop.respondApproval({
        type: "respond-approval",
        missionId,
        threadId,
        approvalId,
        decision: provider === null ? "deny" : "allow",
        answers: provider === null ? undefined : { [webSearchProviderAnswer]: provider },
      });
    } catch (failure) {
      setPending(undefined);
      setError(`${userMessage(failure)} Try again.`);
    }
  }

  return (
    <WebSearchConsentCardView
      approvalId={approvalId}
      bare={bare}
      busy={busy}
      declining={pending === null}
      error={error}
      onDecline={() => void respond(null)}
    >
      {providers.map(({ slug, name, notice, privacyUrl }) => (
        <SearchConnectorView
          key={slug}
          name={name}
          logo={connectorLogos.get(slug)}
          notice={notice}
          privacyUrl={privacyUrl}
          busy={busy}
          turningOn={pending === slug}
          onTurnOn={() => void respond(slug)}
        />
      ))}
    </WebSearchConsentCardView>
  );
}
