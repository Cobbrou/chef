import { IconSettingsSliderHor } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsSliderHor";
import { IconTrashCan } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCan";
import type { Bot, Project } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { effortLabels } from "../../../entities/agent-model";
import { usePiAccountModels } from "../../../features/select-model";

const instructionsPreviewLength = 480;

const addedOn = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

function availabilityText(agent: Bot, projects: ReadonlyArray<Project>) {
  const { availability } = agent;

  if (availability.type === "everywhere") return "Every Project, and missions outside Projects";
  if (availability.type === "outside-projects") return "Only missions outside Projects";

  const names = projects
    .filter((project) => availability.projectIds.includes(project.id))
    .map((project) => project.name);

  return names.length > 0 ? names.join(", ") : "No Project yet";
}

function skillsText(agent: Bot) {
  const { skills } = agent;

  if (skills.type === "all") return "All installed skills";
  if (skills.type === "none" || skills.names.length === 0) return "No skills";

  return skills.names.join(", ");
}

function ModelFact({ agent }: { agent: Bot }) {
  const { catalog } = usePiAccountModels();
  const model = agent.model
    ? (catalog.all.find((item) => item.id === agent.model)?.name ?? agent.model)
    : catalog.default.model
      ? `Pi’s default, ${catalog.default.model.name}`
      : "Pi’s default model";

  return (
    <Fact label="Model">
      {model}
      {agent.effort && (
        <span className="text-muted-foreground"> · {effortLabels[agent.effort]} effort</span>
      )}
    </Fact>
  );
}

function Instructions({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > instructionsPreviewLength;

  if (!text) return <p className="text-sm text-muted-foreground">No instructions yet.</p>;

  return (
    <div className="flex flex-col items-start gap-2">
      <p id="agent-instructions-text" className="text-sm break-words whitespace-pre-wrap">
        {long && !expanded ? `${text.slice(0, instructionsPreviewLength).trimEnd()}…` : text}
      </p>
      {long && (
        <Button
          type="button"
          variant="link"
          size="xs"
          aria-expanded={expanded}
          aria-controls="agent-instructions-text"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : "Show all instructions"}
        </Button>
      )}
    </div>
  );
}

export function AgentDetails({
  id,
  agent,
  projects,
  onDelete,
}: {
  id: string;
  agent: Bot;
  projects: ReadonlyArray<Project>;
  onDelete(): void;
}) {
  return (
    <aside
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex min-h-0 w-80 shrink-0 flex-col border-l"
    >
      <ScrollArea className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-col gap-6 p-4">
          <h2 id={`${id}-title`} className="text-sm font-medium">
            About {agent.name}
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              render={<Link to="/settings/agents/$agentId" params={{ agentId: agent.id }} />}
            >
              <IconSettingsSliderHor aria-hidden="true" />
              Edit agent
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onDelete}>
              <IconTrashCan aria-hidden="true" />
              Delete agent
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-xs text-muted-foreground">Description</h3>
            <p
              className={`text-sm break-words ${agent.description ? "" : "text-muted-foreground"}`}
            >
              {agent.description || "No description yet."}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-xs text-muted-foreground">Instructions</h3>
            <Instructions text={agent.instructions} />
          </div>
          <dl className="flex flex-col gap-5">
            <ModelFact agent={agent} />
            <Fact label="Approvals">
              {agent.approvalMode === "ask"
                ? "Asks before every command or file edit"
                : "Follows the mission’s approval mode"}
            </Fact>
            <Fact label="Works in">{availabilityText(agent, projects)}</Fact>
            <Fact label="Skills">{skillsText(agent)}</Fact>
            <Fact label="MCP servers">
              {agent.mcpServers.length > 0 ? agent.mcpServers.join(", ") : "None"}
            </Fact>
            <Fact label="Added">{addedOn.format(new Date(agent.createdAt))}</Fact>
          </dl>
        </div>
      </ScrollArea>
    </aside>
  );
}
