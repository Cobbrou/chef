import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconCircleCheck } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleCheck";
import { IconCircleDotted } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleDotted";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import type { LocalTool } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { useCallback, useEffect, useRef, useState } from "react";

import { desktop, userMessage } from "../../../shared/api";
import { SettingsPage, SettingsSection, settingsCard } from "./SettingsLayout";

const descriptions: Record<LocalTool["id"], string> = {
  git: "Local repositories and cloning from a Git URL.",
  gh: "GitHub repositories through your local authentication.",
  glab: "GitLab repositories through your local authentication.",
  codex: "Codex CLI. Availability only; no agent is started.",
  claude: "Claude Code CLI. Availability only; no agent is started.",
  opencode: "OpenCode CLI. Availability only; no agent is started.",
};

const categories = [
  { id: "git", title: "Git" },
  { id: "forge", title: "Forges" },
  { id: "harness", title: "Agent harnesses" },
] as const;

const statusLabels: Record<LocalTool["status"], string> = {
  installed: "Installed",
  missing: "Not installed",
  error: "Unavailable",
};

export function ToolsSettings() {
  const [tools, setTools] = useState<ReadonlyArray<LocalTool>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError(undefined);

    try {
      const result = await desktop.tools();

      if (request === generation.current) setTools(result);
    } catch (failure) {
      if (request === generation.current) setError(userMessage(failure));
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    return () => {
      generation.current++;
    };
  }, [refresh]);

  return (
    <SettingsPage
      title="Tools"
      description="CLIs available to the local service. Chef reuses them and their authentication, without storing your tokens."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void refresh()}
        >
          <IconArrowRotateClockwise aria-hidden="true" />
          Refresh tools
        </Button>
      }
    >
      {loading && (
        <p role="status" className="text-sm text-muted-foreground">
          Looking for installed tools…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {categories.map((category) => (
        <SettingsSection key={category.id} title={category.title}>
          <div className={settingsCard}>
            {tools
              .filter((tool) => tool.category === category.id)
              .map((tool) => {
                const Icon =
                  tool.status === "installed"
                    ? IconCircleCheck
                    : tool.status === "missing"
                      ? IconCircleDotted
                      : IconExclamationTriangle;

                return (
                  <article
                    key={tool.id}
                    aria-label={tool.id}
                    className="flex items-start gap-3 px-4 py-3"
                  >
                    <Icon
                      aria-hidden="true"
                      className={`mt-0.5 size-4 shrink-0 ${tool.status === "installed" ? "text-emerald-600" : "text-muted-foreground"}`}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-mono text-sm font-medium">{tool.id}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {descriptions[tool.id]}
                      </p>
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
                          The CLI was found but did not answer --version correctly.
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs">
                      {statusLabels[tool.status]}
                    </span>
                  </article>
                );
              })}
          </div>
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}
