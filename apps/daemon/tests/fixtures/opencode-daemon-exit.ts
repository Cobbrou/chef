import { Effect } from "effect";

import { makeOpenCodeServers } from "../../src/engines/opencode/OpenCodeServer";

const servers = makeOpenCodeServers({
  idle: "1 hour",
  startup: "10 seconds",
  healthInterval: "1 hour",
});

await Effect.runPromise(
  Effect.scoped(
    servers.acquire({
      executable: process.argv[2]!,
      environment: process.env,
      launchArguments: [],
    }),
  ),
);

process.exit(0);
