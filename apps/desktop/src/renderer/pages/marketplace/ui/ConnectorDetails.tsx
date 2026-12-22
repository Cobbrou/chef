import { IconCircleInfo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleInfo";
import { IconShield } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconShield";
import type { MarketplaceConnector } from "@chef/domain";
import { Alert, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Link } from "@tanstack/react-router";

import { useDesktopState } from "../../../shared/api";
import { connectorServer } from "../lib/connectors";
import { ConnectorAction } from "./ConnectorEntry";
import { ConnectorRow, useConnectorChecks } from "./ConnectorsSection";
import {
  BackLabel,
  ConnectorIcon,
  DetailPage,
  DetailSection,
  EntrySection,
} from "./MarketplaceLayout";
import { MissingEntry } from "./MissingEntry";

export function MarketplaceConnectorDetails({ slug }: { slug: string }) {
  return (
    <MissingEntry section="connectors">
      {(catalog) => {
        const connector = catalog.connectors.find((item) => item.slug === slug);

        return connector && <Details key={slug} connector={connector} />;
      }}
    </MissingEntry>
  );
}

const none = [] as const;

function Details({ connector }: { connector: MarketplaceConnector }) {
  const { view, connectionLost } = useDesktopState();
  const servers = view.status === "ready" ? view.snapshot.mcpServers : none;
  const server = connectorServer(connector, servers);

  useConnectorChecks(servers, connectionLost);

  return (
    <DetailPage
      back={
        <Link to="/marketplace/connectors">
          <BackLabel>Connectors</BackLabel>
        </Link>
      }
      media={<ConnectorIcon slug={connector.slug} large />}
      name={connector.name}
      summary={connector.summary}
      actions={<ConnectorAction connector={connector} server={server} offline={connectionLost} />}
      facts={[
        ["Made by", connector.author],
        ["Account", connector.signIn ? "Sign in with your browser" : "Not needed"],
        ["MCP server", connector.url],
      ]}
    >
      <DetailSection title="What it does">
        <p className="text-sm">{connector.description}</p>
      </DetailSection>
      {connector.setup && server?.status.type !== "connected" && (
        <Alert role="note">
          <IconCircleInfo aria-hidden="true" />
          <AlertTitle>Before you connect</AlertTitle>
          <AlertDescription>{connector.setup}</AlertDescription>
        </Alert>
      )}
      {server && (
        <EntrySection title="Connection" layout="list">
          <ConnectorRow server={server} connector={undefined} offline={connectionLost} />
        </EntrySection>
      )}
      {connector.signIn && (
        <Alert role="note">
          <IconShield aria-hidden="true" />
          <AlertTitle>Agents act with your account</AlertTitle>
          <AlertDescription>
            They can read and change what you can in {connector.name}. Each tool call follows your
            approval settings.
          </AlertDescription>
        </Alert>
      )}
    </DetailPage>
  );
}
