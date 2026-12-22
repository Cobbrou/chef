import type { MarketplaceConnector, McpServer } from "@chef/domain";

import { matches } from "./entries";

const sameAddress = (left: string, right: string) =>
  left.replace(/\/$/, "") === right.replace(/\/$/, "");

const isFor = (connector: MarketplaceConnector, { transport }: McpServer) =>
  transport.type === "http" && sameAddress(transport.url, connector.url);

export const connectorServer = (
  connector: MarketplaceConnector,
  servers: ReadonlyArray<McpServer>,
) => servers.find((server) => isFor(connector, server));

export const serverConnector = (
  server: McpServer,
  connectors: ReadonlyArray<MarketplaceConnector>,
) => connectors.find((connector) => isFor(connector, server));

export const connectorMatches = (query: string, connector: MarketplaceConnector) =>
  matches(query, connector.name, connector.summary, connector.description);

export const address = ({ transport }: McpServer) =>
  transport.type === "stdio" ? [transport.command, ...transport.args].join(" ") : transport.url;
