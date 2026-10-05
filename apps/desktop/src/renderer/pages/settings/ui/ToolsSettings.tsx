import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { Button } from "@chef/ui/components/button";
import { useEffect } from "react";

import { useEnvironmentStore } from "../../../shared/model";
import { ToolStatusBadge, ToolStatusIcon } from "../lib/tools";
import { SettingsPage, SettingsSection, settingsCard } from "./SettingsLayout";

// Forge CLIs are reported on the Forges page, next to their sign-ins.
const sections = [
  { title: "Git", ids: ["git"] },
  { title: "Agent harnesses", ids: ["codex", "claude", "opencode"] },
] as const;

const descriptions: Record<(typeof sections)[number]["ids"][number], string> = {
  git: "Local repositories and cloning from a Git URL.",
  codex: "Codex CLI. Availability only; no agent is started.",
  claude: "Claude Code CLI. Availability only; no agent is started.",
  opencode: "OpenCode CLI. Availability only; no agent is started.",
};

export function ToolsSettings() {
  const tools = useEnvironmentStore((state) => state.tools);
  const toolsLoading = useEnvironmentStore((state) => state.toolsLoading);
  const toolsError = useEnvironmentStore((state) => state.toolsError);
  const loadTools = useEnvironmentStore((state) => state.loadTools);
  const refreshTools = useEnvironmentStore((state) => state.refreshTools);

  useEffect(() => {
    loadTools();
  }, [loadTools]);

  return (
    <SettingsPage
      title="Tools"
      description="CLIs available to the local service. Chef reuses them and their authentication, without storing your tokens."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={toolsLoading}
          onClick={refreshTools}
        >
          <IconArrowRotateClockwise aria-hidden="true" />
          Refresh tools
        </Button>
      }
    >
      {tools === undefined && toolsError === undefined && (
        <p role="status" className="text-sm text-muted-foreground">
          Looking for installed tools…
        </p>
      )}
      {toolsError && (
        <p role="alert" className="text-sm text-destructive">
          {toolsError}
        </p>
      )}
      {sections.map((section) => (
        <SettingsSection key={section.title} title={section.title}>
          <div className={settingsCard}>
            {section.ids.map((id) => {
              const tool = tools?.find((entry) => entry.id === id);

              if (!tool) return null;

              return (
                <article key={id} aria-label={id} className="flex items-start gap-3 px-4 py-3">
                  <ToolStatusIcon status={tool.status} className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-mono text-sm font-medium">{id}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{descriptions[id]}</p>
                    {tool.version && (
                      <p className="mt-1.5 font-mono text-xs break-all text-muted-foreground">
                        {tool.version}
                      </p>
                    )}
                    {tool.status === "missing" && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        Install this CLI, then refresh. It must be on the local service’s PATH.
                      </p>
                    )}
                    {tool.status === "error" && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        The CLI was found but did not answer its version command correctly.
                      </p>
                    )}
                  </div>
                  <ToolStatusBadge status={tool.status} />
                </article>
              );
            })}
          </div>
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}
