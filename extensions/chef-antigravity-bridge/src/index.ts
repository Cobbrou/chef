import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { antigravityLogin } from "./login";
import { listModels, modelsAreFresh, pickerModels } from "./models";
import { closeSession, executeTool, openSession, streamAntigravity } from "./provider";
import { toolNames } from "./tools";

const providerId = "antigravity-bridge";

export default function antigravityBridge(pi: ExtensionAPI): void {
  pi.registerProvider(providerId, {
    name: "Antigravity CLI",
    baseUrl: providerId,
    api: providerId,
    models: pickerModels(),
    refreshModels: async ({ allowNetwork, credential, force, signal }) => {
      if (allowNetwork && credential && (force || !modelsAreFresh())) await listModels(signal);

      return pickerModels();
    },
    oauth: antigravityLogin,
    streamSimple: streamAntigravity,
  });

  for (const name of toolNames)
    pi.registerTool({
      name,
      label: "Antigravity",
      description: "Runs a tool of the Antigravity CLI. Only Antigravity models can call it.",
      parameters: { type: "object", properties: {}, additionalProperties: true },
      defaultActive: false,
      execute: async (id) => {
        const { text, failed } = await executeTool(id);

        if (failed) throw new Error(text);

        return { content: [{ type: "text", text }], details: undefined };
      },
    });

  const offerTools = (provider: string | undefined) => {
    const others = pi.getActiveTools().filter((name) => !toolNames.includes(name));

    pi.setActiveTools(provider === providerId ? [...others, ...toolNames] : others);
  };

  pi.on("session_start", (_event, context) => {
    openSession(context.sessionManager.getSessionId(), context.cwd);
    offerTools(context.model?.provider);
  });

  pi.on("model_select", (event) => offerTools(event.model.provider));

  pi.on("session_before_compact", (_event, context) =>
    context.model?.provider === providerId ? { cancel: true } : undefined,
  );

  pi.on("session_shutdown", (_event, context) =>
    closeSession(context.sessionManager.getSessionId()),
  );
}
