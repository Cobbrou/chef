import { randomUUID } from "node:crypto";

import { type Bot, MarketplaceManifest } from "@chef/domain";
import { Schema } from "effect";

import dev from "../../../../marketplace/agents/dev.md" with { type: "text" };
import recruiter from "../../../../marketplace/agents/dr-eggbot.md" with { type: "text" };
import lead from "../../../../marketplace/agents/lead.md" with { type: "text" };
import reviewer from "../../../../marketplace/agents/reviewer.md" with { type: "text" };
import catalog from "../../../../marketplace/catalog.json";

const instructions = new Map([
  ["lead", lead],
  ["dev", dev],
  ["reviewer", reviewer],
  ["dr-eggbot", recruiter],
]);

const { agents } = Schema.decodeUnknownSync(MarketplaceManifest)(catalog);

export const starterAgents = (): ReadonlyArray<Omit<Bot, "position">> =>
  agents.map((agent) => ({
    id: randomUUID(),
    name: agent.name,
    title: agent.title,
    description: agent.description,
    instructions: (instructions.get(agent.slug) ?? agent.description).trim(),
    image: null,
    avatar: agent.avatar,
    harnessId: "pi",
    agentAccountId: null,
    model: null,
    effort: null,
    approvalMode: "auto",
    skills: agent.focused ? { type: "selected", names: agent.builtinSkills } : { type: "all" },
    mcpServers: [],
    availability: { type: "everywhere" },
    createdAt: new Date().toISOString(),
    archivedAt: null,
  }));
