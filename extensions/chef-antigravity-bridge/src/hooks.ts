import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";

import { z } from "zod";

const waitForUserSeconds = 7 * 24 * 60 * 60;

const ToolCall = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  args: z.record(z.string(), z.json()).nullish(),
});

const HookEvent = z.discriminatedUnion("hookEventName", [
  z.object({ hookEventName: z.literal("PreInvocation"), conversationId: z.string() }),
  z.object({
    hookEventName: z.literal("PreToolUse"),
    conversationId: z.string(),
    stepIdx: z.number(),
    toolCall: ToolCall,
  }),
  z.object({
    hookEventName: z.literal("PostToolUse"),
    conversationId: z.string(),
    toolCall: ToolCall,
    result: z.string().nullish(),
    error: z.string().nullish(),
  }),
]);

export type HookEvent = z.infer<typeof HookEvent>;

export interface HookAnswer {
  readonly decision?: "auto_approve" | "deny";
  readonly reason?: string;
  readonly injectSteps?: ReadonlyArray<{ readonly userMessage: string }>;
}

export interface Hooks {
  readonly directory: string;
  readonly url: string;
  readonly close: () => void;
}

const quoted = (path: string): string =>
  process.platform === "win32" ? `"${path}"` : `'${path.replaceAll("'", `'\\''`)}'`;

function hooksFile(): string {
  const script = fileURLToPath(new URL("./hook.mjs", import.meta.url));
  const hook = {
    type: "command",
    command: `${quoted(process.execPath)} ${quoted(script)}`,
    timeout: waitForUserSeconds,
  };

  const everyTool = [{ matcher: "*", hooks: [hook] }];

  return JSON.stringify({
    chef: { PreInvocation: [hook], PreToolUse: everyTool, PostToolUse: everyTool },
  });
}

export async function openHooks(handle: (event: HookEvent) => Promise<HookAnswer>): Promise<Hooks> {
  const token = `/${randomUUID()}`;

  const server = createServer((request, response) => {
    const refuse = () => {
      response.statusCode = 400;
      response.end();
    };

    if (request.url !== token) {
      refuse();

      return;
    }

    void text(request)
      .then((body) => handle(HookEvent.parse(JSON.parse(body))))
      .then((answer) => response.end(JSON.stringify(answer)))
      .catch(refuse);
  });

  const listening = Promise.withResolvers<void>();

  server.once("error", listening.reject);
  server.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;

  const { port } = z.object({ port: z.number() }).parse(server.address());

  const directory = mkdtempSync(join(tmpdir(), "chef-antigravity-"));

  mkdirSync(join(directory, ".agents"));
  writeFileSync(join(directory, ".agents", "hooks.json"), hooksFile(), { mode: 0o600 });

  return {
    directory,
    url: `http://127.0.0.1:${port}${token}`,
    close: () => {
      server.close();
      server.closeAllConnections();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
