import type { HarnessId } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chef/ui/components/select";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";

import { desktop, RequestError, useDesktopState, userMessage } from "../../../shared/api";
import { useEnvironmentStore } from "../../../shared/model";
import {
  ConversationPrompt,
  containsRepositoryMention,
  mentionedRepositoryIds,
  repositoryMention,
} from "../../../shared/ui/conversation-prompt";

export function NewThreadComposer({ initialProjectId }: { initialProjectId?: string }) {
  const { view } = useDesktopState();
  const navigate = useNavigate();
  const id = useId();
  const projects = view.status === "ready" ? view.snapshot.projects : [];
  const initialProject =
    projects.find((item) => item.id === initialProjectId) ??
    (initialProjectId === undefined && projects.length === 1 ? projects[0] : undefined);

  const [projectId, setProjectId] = useState<string | null>(initialProject?.id ?? null);
  const [harnessId, setHarnessId] = useState<HarnessId | null>(null);
  const [prompt, setPrompt] = useState("");
  const [staleMentions, setStaleMentions] = useState<string[]>([]);
  const [mode, setMode] = useState<"worktree" | "checkout">("worktree");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field: string }>();
  const project = projects.find((item) => item.id === projectId);
  const { harnesses, harnessesLoading, harnessesError, loadHarnesses, refreshHarnesses } =
    useEnvironmentStore();

  const available = (harnesses ?? []).filter((item) => item.available);
  const selectedHarness = harnesses?.find((item) => item.id === harnessId);
  const mentionWarning =
    "Repository mentions came from another Project. Remove them and reselect the repositories before starting.";

  const current = useRef(true);
  const submitting = useRef(false);
  const fields = useRef<Record<string, HTMLElement | null>>({});
  const restoreField = useRef<string | undefined>(undefined);

  useEffect(() => {
    current.current = true;
    loadHarnesses();

    return () => {
      current.current = false;
    };
  }, [loadHarnesses]);

  useEffect(() => {
    if (harnessId === null) {
      const initial = harnesses?.find((item) => item.available);

      if (initial) setHarnessId(initial.id);
    }
  }, [harnesses, harnessId]);

  useEffect(() => {
    if (!busy && restoreField.current) {
      focusField(restoreField.current);
      restoreField.current = undefined;
    }
  }, [busy, error]);

  function changeProject(value: string | null) {
    if (value === projectId) return;
    const repositories = project?.repositories ?? [];
    const mentions = repositories
      .filter((repository) =>
        containsRepositoryMention(prompt, repositoryMention(repository, repositories)),
      )
      .map((repository) => repositoryMention(repository, repositories));

    setStaleMentions((current) => [...new Set([...current, ...mentions])]);
    setProjectId(value);
    setError(undefined);
  }

  function changePrompt(value: string) {
    setPrompt(value);
    setError((current) => (current?.field === "prompt" ? undefined : current));
    setStaleMentions((current) =>
      current.filter((mention) => containsRepositoryMention(value, mention)),
    );
  }

  function focusField(field: string) {
    const target = fields.current[field];
    target?.focus();

    if (!target || document.activeElement !== target) fields.current.prompt?.focus();
  }

  function fail(message: string, field = "prompt") {
    const input = field === "project" || field === "harness" ? field : "prompt";
    setError({ message, field: input });

    if (submitting.current) restoreField.current = input;
    else focusField(input);
  }

  async function submit() {
    if (submitting.current) return;
    if (!project) return fail("Choose a Project before starting a conversation.", "project");
    if (staleMentions.length > 0) return fail(mentionWarning);
    if (!selectedHarness?.available)
      return fail(
        selectedHarness?.message ??
          (harnessId
            ? "The selected harness is unavailable. Refresh harnesses or choose another harness."
            : "Install and sign in to a supported harness, then refresh harnesses."),
        "harness",
      );

    if (selectedHarness.authentication === "required")
      return fail(
        selectedHarness.message ??
          "Sign in with the selected harness's CLI, then refresh harnesses.",
        "harness",
      );

    if (!prompt.trim()) return fail("Describe what you would like the agent to work on.");
    if (prompt.length > 16384) return fail("Shorten your prompt to 16,384 characters or fewer.");
    submitting.current = true;
    setBusy(true);
    setError(undefined);

    try {
      const response = await desktop.startConversation({
        type: "start-conversation",
        projectId: project.id,
        harnessId: selectedHarness.id,
        mode,
        prompt,
        repositoryIds: mentionedRepositoryIds(prompt, project.repositories),
      });

      if (current.current)
        await navigate({ to: "/threads/$threadId", params: { threadId: response.threadId } });
    } catch (failure) {
      if (current.current)
        fail(userMessage(failure), failure instanceof RequestError ? failure.field : undefined);
    } finally {
      submitting.current = false;

      if (current.current) setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="m-auto w-full max-w-3xl px-6 py-12">
      <h1 id={`${id}-title`} className="sr-only">
        New thread
      </h1>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label htmlFor={`${id}-project`} className="sr-only">
          Project
        </label>
        <Select
          items={projects.map((item) => ({ value: item.id, label: item.name }))}
          value={projectId}
          disabled={busy || projects.length === 0}
          onValueChange={changeProject}
        >
          <SelectTrigger
            id={`${id}-project`}
            className="max-w-full"
            ref={(element) => {
              fields.current.project = element;
            }}
            aria-invalid={error?.field === "project"}
            aria-describedby={error?.field === "project" ? `${id}-error` : undefined}
          >
            <SelectValue placeholder="Choose a Project" />
          </SelectTrigger>
          <SelectContent>
            {projects.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {projects.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Create a Project to start an AI conversation. Repositories are optional.
          </p>
          <Button variant="outline" render={<Link to="/settings/projects" />}>
            Manage Projects
          </Button>
        </div>
      ) : (
        <ConversationPrompt
          value={prompt}
          onValueChange={changePrompt}
          repositories={project?.repositories ?? []}
          onSubmit={() => void submit()}
          busy={busy || harnessesLoading}
          disabled={busy || view.status !== "ready"}
          label="Prompt"
          submitLabel="Start conversation"
          error={
            staleMentions.length > 0
              ? mentionWarning
              : error?.field === "prompt"
                ? error.message
                : undefined
          }
          autoFocus
          inputRef={(element) => {
            fields.current.prompt = element;
          }}
        >
          <label htmlFor={`${id}-mode`} className="sr-only">
            Workspace
          </label>
          <Select
            items={[
              { value: "worktree", label: "New worktree" },
              { value: "checkout", label: "Existing checkout" },
            ]}
            value={mode}
            disabled={busy}
            onValueChange={(value) => {
              if (value === "worktree" || value === "checkout") setMode(value);
            }}
          >
            <SelectTrigger id={`${id}-mode`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="worktree">New worktree</SelectItem>
              <SelectItem value="checkout">Existing checkout</SelectItem>
            </SelectContent>
          </Select>
          <label htmlFor={`${id}-harness`} className="sr-only">
            Harness
          </label>
          <Select
            items={(harnesses ?? []).map((item) => ({ value: item.id, label: item.name }))}
            value={harnessId}
            disabled={busy || harnessesLoading || available.length === 0}
            onValueChange={(value) => {
              const selected = available.find((item) => item.id === value);

              if (selected) setHarnessId(selected.id);
              setError(undefined);
            }}
          >
            <SelectTrigger
              id={`${id}-harness`}
              ref={(element) => {
                fields.current.harness = element;
              }}
              aria-invalid={error?.field === "harness"}
              aria-describedby={error?.field === "harness" ? `${id}-error` : undefined}
            >
              <SelectValue
                placeholder={harnessesLoading ? "Checking harnesses…" : "No available harness"}
              />
            </SelectTrigger>
            <SelectContent>
              {(harnesses ?? []).map((item) => (
                <SelectItem key={item.id} value={item.id} disabled={!item.available}>
                  {item.name}
                  {!item.available
                    ? " · Unavailable"
                    : item.authentication === "required"
                      ? " · Sign-in required"
                      : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ConversationPrompt>
      )}
      {error && error.field !== "prompt" && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-destructive">
          {error.message}
        </p>
      )}
      <div className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
        {project && (
          <p>
            {mode === "checkout"
              ? "The agent works in existing checkouts. Edits change their files directly, including uncommitted changes."
              : "The agent chooses the repositories it needs and creates separate worktrees. It generates the Thread title and branch names."}
          </p>
        )}
        {project?.repositories.length === 0 && (
          <p>
            This Project has no repositories. The conversation can start without repository context.
          </p>
        )}
        <p role="status">
          {busy
            ? "Starting conversation…"
            : harnessesLoading
              ? "Checking installed harnesses…"
              : ""}
        </p>
        {harnessesError && <p role="alert">{harnessesError} Refresh harnesses to try again.</p>}
        {selectedHarness &&
          (!selectedHarness.available || selectedHarness.authentication !== "ready") && (
            <p>
              {selectedHarness.name}:{" "}
              {selectedHarness.message ??
                (!selectedHarness.available
                  ? "This harness is unavailable. Refresh or choose another harness."
                  : selectedHarness.authentication === "required"
                    ? "Sign in with this harness's CLI, then refresh."
                    : "Sign-in will be checked when the conversation starts.")}
            </p>
          )}
        <details>
          <summary className="cursor-pointer focus-visible:outline-2 focus-visible:outline-ring">
            Harness availability
          </summary>
          <ul className="mt-2 space-y-1">
            {(harnesses ?? []).map((item) => (
              <li key={item.id}>
                {item.name}:{" "}
                {item.message ??
                  (item.available
                    ? item.authentication === "ready"
                      ? "Ready."
                      : "Sign-in will be checked when starting."
                    : "Unavailable.")}
              </li>
            ))}
          </ul>
        </details>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || harnessesLoading}
          onClick={() => {
            setError((current) => (current?.field === "harness" ? undefined : current));
            refreshHarnesses();
          }}
        >
          Refresh harnesses
        </Button>
        <Button variant="outline" size="sm" render={<Link to="/settings/tools" />}>
          Open Tools settings
        </Button>
      </div>
    </section>
  );
}
