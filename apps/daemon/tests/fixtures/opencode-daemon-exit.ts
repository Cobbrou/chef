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

// SAFETY: "hang" keeps this daemon stand-in alive with the server idle so the test can SIGKILL it, skipping every exit handler.
if (process.argv[3] === "hang") {
  console.log("ready");
  setInterval(() => undefined, 60_000);
} else process.exit(0);
