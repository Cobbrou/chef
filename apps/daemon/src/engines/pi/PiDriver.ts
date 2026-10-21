import { Effect } from "effect";

import type { EngineDriver } from "../Engine";
import { EngineOptionUnsupported } from "../EngineOptions";
import { piAccounts } from "./PiAccounts";
import { piCapabilities } from "./PiCapabilities";
import { openPiSession } from "./PiSession";

export const piDriver: EngineDriver = {
  kind: "pi",
  displayName: "Pi",
  capabilities: piCapabilities,
  openSession: openPiSession,
  generate: () =>
    Effect.fail(
      new EngineOptionUnsupported({
        option: "structuredOutput",
        message:
          "Pi can't constrain a reply to a JSON schema, so it can't write titles, rephrasings, drafts or commit messages.",
      }),
    ),
  accounts: piAccounts,
};
