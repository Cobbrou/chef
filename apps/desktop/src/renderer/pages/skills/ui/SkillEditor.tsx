import { IconArrowLeft } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowLeft";
import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconChevronRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronRight";
import { IconSparklesTwo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSparklesTwo";
import { IconTrashCan } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconTrashCan";
import {
  type InstalledSkill,
  type SkillAssist,
  skillContentLimit,
  skillDescriptionLimit,
  type SkillDocument,
} from "@chef/domain";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import { ComposerSparkles } from "@chef/ui/components/composer";
import { Kbd } from "@chef/ui/components/kbd";
import {
  MarkdownDocument,
  type MarkdownDocumentHandle,
} from "@chef/ui/components/markdown-document";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Skeleton } from "@chef/ui/components/skeleton";
import { Spinner } from "@chef/ui/components/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import {
  AskAiBar,
  assistsWithAi,
  type AskAiPhase,
  type AskAiRequest,
  type AssistantChoice,
} from "../../../widgets/ask-ai";
import type { ChangeSkills } from "../lib/skills";
import { RemoveSkillDialog } from "./RemoveSkillDialog";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; document: SkillDocument };

type EditorProps = {
  skill: InstalledSkill;
  cliDisabled: boolean;
  change: ChangeSkills;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose(): void;
  onRemoved(): void;
  onExternalChange(): void;
};

export function SkillEditor(props: EditorProps) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { skill } = props;

  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });

    desktop.readSkill({ name: skill.name }).then(
      (document) => current && setLoad({ status: "ready", document }),
      (cause: unknown) => current && setLoad({ status: "error", message: userMessage(cause) }),
    );

    return () => {
      current = false;
    };
  }, [skill.name, attempt]);

  if (load.status !== "ready")
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <EditorHeader {...props} title={skill.name} />
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-14 pt-14">
          {load.status === "error" ? (
            <Alert variant="destructive">
              <AlertTitle>Couldn’t open {skill.name}</AlertTitle>
              <AlertDescription>{load.message}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Try again
                </Button>
              </AlertAction>
            </Alert>
          ) : (
            <div aria-busy="true" aria-label={`Loading ${skill.name}`} className="grid gap-4">
              <Skeleton className="h-10 w-64" />
              <Skeleton className="h-4 w-96" />
              <Skeleton className="h-40 w-full" />
            </div>
          )}
        </div>
      </div>
    );

  return skill.source.type === "local" ? (
    <LocalSkillEditor {...props} document={load.document} />
  ) : (
    <InstalledSkillView {...props} document={load.document} />
  );
}

function EditorHeader({
  skill,
  title,
  onClose,
  children,
}: Pick<EditorProps, "skill" | "onClose"> & { title: string; children?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border/60 px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        className="lg:hidden"
        aria-label="Back to skills"
        onClick={onClose}
      >
        <IconArrowLeft aria-hidden="true" />
      </Button>
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 flex-1 items-center gap-1 px-1 text-sm text-muted-foreground"
      >
        <IconSparklesTwo aria-hidden="true" className="size-4 shrink-0" />
        <span className="shrink-0">
          {skill.source.type === "local" ? "Your skills" : "skills.sh"}
        </span>
        <IconChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <span aria-current="page" className="truncate text-foreground">
          {title}
        </span>
      </nav>
      {children}
    </header>
  );
}

function SkillMeta({ skill }: { skill: InstalledSkill }) {
  return (
    <p className="mt-3 mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      {skill.source.type === "skills.sh" ? (
        <Badge variant="secondary" className="max-w-72">
          <span className="truncate">skills.sh · {skill.source.origin}</span>
        </Badge>
      ) : (
        <Badge variant="outline">Local</Badge>
      )}
      <span>{`Type /${skill.name} to mention it`}</span>
      <span aria-hidden="true">·</span>
      <span className="min-w-0 truncate" title={skill.directory}>
        {skill.directory}
      </span>
    </p>
  );
}

function InstalledSkillView({ document, ...props }: EditorProps & { document: SkillDocument }) {
  const { skill, cliDisabled, change, headingRef, onRemoved } = props;
  const [updating, setUpdating] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function update() {
    setUpdating(true);

    try {
      await change({ type: "update-skills", names: [skill.name] });

      toast.success(`${skill.name} is up to date`);
      props.onExternalChange();
    } catch (failure) {
      toast.error(userMessage(failure));
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <EditorHeader {...props} title={skill.name}>
        <Button
          variant="ghost"
          size="sm"
          disabled={cliDisabled || updating}
          aria-busy={updating || undefined}
          aria-label={updating ? `Updating ${skill.name}` : `Update ${skill.name}`}
          onClick={() => void update()}
        >
          {updating ? <Spinner aria-hidden /> : <IconArrowRotateClockwise aria-hidden="true" />}
          {updating ? "Updating…" : "Update"}
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={cliDisabled || updating}
                aria-label={`Remove ${skill.name}`}
                onClick={() => setConfirmRemove(true)}
              >
                <IconTrashCan aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Remove skill</TooltipContent>
        </Tooltip>
      </EditorHeader>
      <ScrollArea className="min-h-0 flex-1">
        <article className="mx-auto flex w-full max-w-3xl flex-col px-14 pt-14 pb-12">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-4xl leading-tight font-semibold tracking-tight break-all outline-none"
          >
            {skill.name}
          </h2>
          <SkillMeta skill={skill} />
          <p className="mb-2 text-xs font-medium text-muted-foreground">Description</p>
          <p className="mb-8 text-base text-pretty">
            {document.description || <span className="italic">No description</span>}
          </p>
          <p role="note" className="mb-6 text-sm text-muted-foreground">
            Installed from skills.sh, so it’s read-only here: Update replaces it with the latest
            version from its source.
          </p>
          <MarkdownDocument
            key={document.content}
            defaultValue={document.content}
            readOnly
            aria-label="Instructions"
          />
        </article>
      </ScrollArea>
      <RemoveSkillDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        skill={skill}
        change={change}
        onRemoved={onRemoved}
      />
    </div>
  );
}

type Content = { description: string; content: string };

type SaveState =
  | { status: "saved" | "saving" }
  | { status: "invalid" }
  | { status: "error"; message: string };

type Assist = "idle" | "working" | "landed";

const saveDelay = 500;

const askShortcut = navigator.platform.startsWith("Mac") ? "⌘J" : "Ctrl+J";

const contentOf = (description: string, content: string): Content => ({
  description: description.trim(),
  content,
});

const sameContent = (a: Content | null, b: Content) =>
  a !== null && a.description === b.description && a.content === b.content;

function phaseOf(job: SkillAssist | undefined, askError: string | null): AskAiPhase {
  switch (job?.status) {
    case "working":
      return { kind: "working", instruction: job.instruction };
    case "applied":
      return {
        kind: "applied",
        instruction: job.instruction,
        alsoChanged: job.redescribed ? "description" : null,
      };
    case "failed":
      return { kind: "compose", error: job.message };
    case undefined:
      return { kind: "compose", error: askError };
  }
}

function LocalSkillEditor({ document, ...props }: EditorProps & { document: SkillDocument }) {
  const { skill, change, headingRef, onRemoved, onExternalChange } = props;
  const { view } = useDesktopState();
  const editor = useRef<MarkdownDocumentHandle>(null);
  const [description, setDescription] = useState(document.description);
  const latestDescription = useRef(description);
  const [content, setContent] = useState(document.content);
  const [ask, setAsk] = useState<{ selection: string | null } | null>(null);
  const [landed, setLanded] = useState(false);

  const [starting, setStarting] = useState<{
    requestId: string;
    instruction: string;
    revision: number | null;
  } | null>(null);

  const [askError, setAskError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ status: "saved" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pending = useRef<Content | null>(null);
  const persisted = useRef<Content | null>(contentOf(document.description, document.content));
  const saving = useRef(false);
  const echo = useRef(false);
  const startingId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const snapshot = view.status === "ready" ? view.snapshot : undefined;
  const [assistant, setAssistant] = useState<AssistantChoice | null>(null);
  const assistants = snapshot?.agentAccounts.filter(assistsWithAi) ?? [];
  const fallback = assistants[0]?.id;

  const assistantChoice =
    assistant && assistants.some((account) => account.id === assistant.agentAccountId)
      ? assistant
      : fallback
        ? { agentAccountId: fallback, model: null, effort: null }
        : null;

  const stored = snapshot?.skillAssists.find((item) => item.name === skill.name);
  const job = stored?.requestId === dismissed ? undefined : stored;
  const starts =
    starting !== null &&
    (starting.revision === null || (snapshot?.revision ?? 0) < starting.revision);

  const phase: AskAiPhase = starts
    ? { kind: "working", instruction: starting.instruction }
    : phaseOf(job, askError);

  const working = phase.kind === "working";
  const shownAsk = ask ?? (job ? { selection: job.selection } : null);
  const assist: Assist = working ? "working" : landed ? "landed" : "idle";
  const seenAssist = useRef(stored);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const next = pending.current;

    if (!next) return true;

    if (next.description === "") {
      setSave({ status: "invalid" });

      return false;
    }

    pending.current = null;
    persisted.current = next;
    saving.current = true;
    setSave({ status: "saving" });

    try {
      await change({ type: "update-skill", name: skill.name, ...next });

      if (!pending.current) setSave({ status: "saved" });

      return true;
    } catch (failure) {
      persisted.current = null;
      pending.current ??= next;
      setSave({ status: "error", message: userMessage(failure) });

      return false;
    } finally {
      saving.current = false;
    }
  }, [change, skill.name]);

  function schedule(nextDescription: string, nextContent: string) {
    const next = contentOf(nextDescription, nextContent);

    if (sameContent(persisted.current, next)) {
      clearTimeout(timer.current);
      pending.current = null;

      if (!saving.current) setSave({ status: "saved" });

      return;
    }

    pending.current = next;
    clearTimeout(timer.current);

    if (next.description === "") {
      setSave({ status: "invalid" });

      return;
    }

    setSave({ status: "saving" });
    timer.current = setTimeout(() => void flush(), saveDelay);
  }

  useEffect(() => {
    const persist = () => void flush();
    window.addEventListener("pagehide", persist);

    return () => {
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, [flush]);

  useEffect(() => {
    if (!landed) return;
    const settle = setTimeout(() => setLanded(false), 1000);

    return () => clearTimeout(settle);
  }, [landed]);

  // SAFETY: the daemon writes AI results into SKILL.md, outside the snapshot, so a result that just landed is read back from disk and replaces what the editor shows; edits are locked while the AI works.
  useEffect(() => {
    const before = seenAssist.current;
    seenAssist.current = stored;

    if (
      stored?.status !== "applied" ||
      (before?.requestId === stored.requestId && before.status === "applied")
    )
      return;

    let current = true;

    desktop.readSkill({ name: skill.name }).then(
      (next) => {
        if (!current) return;
        const shown = contentOf(next.description, next.content);
        persisted.current = shown;
        pending.current = null;
        show(shown);
        setSave({ status: "saved" });
        setLanded(true);
        onExternalChange();
      },
      (cause: unknown) => current && setAskError(userMessage(cause)),
    );

    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored?.requestId, stored?.status]);

  function show(next: Content) {
    if (latestDescription.current.trim() !== next.description) changeDescription(next.description);
    if (next.content === content) return;
    echo.current = true;
    setContent(next.content);
    editor.current?.setMarkdown(next.content);
  }

  function changeDescription(next: string) {
    latestDescription.current = next;
    setDescription(next);
  }

  function openAsk() {
    if (shownAsk || working) return;
    setAskError(null);
    setAsk({ selection: editor.current?.markSelection() ?? null });
  }

  function dismiss(requestId: string) {
    setDismissed(requestId);
    void desktop.cancelSkillImprovement(requestId).catch(() => undefined);
  }

  function closeAsk() {
    if (starts) dismiss(starting.requestId);
    else if (job) dismiss(job.requestId);

    startingId.current = null;
    setStarting(null);
    setAsk(null);
    setAskError(null);
    editor.current?.releaseSelection();
    requestAnimationFrame(() => editor.current?.focus());
  }

  async function runAi({ instruction, context }: AskAiRequest) {
    if (assistantChoice === null || startingId.current || working) return;
    const requestId = crypto.randomUUID();
    const selection = shownAsk?.selection ?? null;
    startingId.current = requestId;
    setAsk({ selection });
    setAskError(null);
    setStarting({ requestId, instruction, revision: null });

    // SAFETY: a selection comes back in the editor's markdown, which can differ in formatting from SKILL.md as written; saving that markdown first lets the daemon find the selection in the stored text.
    let sent = content;

    if (selection !== null && editor.current) {
      sent = editor.current.getMarkdown();

      if (!sameContent(persisted.current, contentOf(latestDescription.current, sent))) {
        clearTimeout(timer.current);
        pending.current = contentOf(latestDescription.current, sent);
      }
    }

    try {
      if (!(await flush())) {
        startingId.current = null;
        setStarting(null);
        setAskError("Couldn’t save the skill, so the AI didn’t start. Fix it and try again.");

        return;
      }

      const started = await desktop.improveSkill({
        requestId,
        name: skill.name,
        agentAccountId: assistantChoice.agentAccountId,
        model: assistantChoice.model,
        effort: assistantChoice.effort,
        description: latestDescription.current.trim(),
        content: sent,
        selection,
        instruction,
        context,
      });

      if (startingId.current !== requestId) {
        void desktop.cancelSkillImprovement(requestId).catch(() => undefined);

        return;
      }

      setStarting({ requestId, instruction, revision: started.revision });
    } catch (failure) {
      if (startingId.current !== requestId) return;
      setStarting(null);
      setAskError(userMessage(failure));
    } finally {
      if (startingId.current === requestId) startingId.current = null;
    }
  }

  function stopAi() {
    let requestId: string;

    if (starts) requestId = starting.requestId;
    else if (job?.status === "working") requestId = job.requestId;
    else return;

    setAsk(shownAsk);
    startingId.current = null;
    setStarting(null);
    dismiss(requestId);
  }

  function dismissError() {
    setAskError(null);

    if (job?.status !== "failed") return;
    setAsk(shownAsk);
    dismiss(job.requestId);
  }

  function undoAi() {
    if (job?.status === "applied") {
      show(job.previous);
      clearTimeout(timer.current);
      pending.current = contentOf(job.previous.description, job.previous.content);
      void flush().then((saved) => saved && onExternalChange());
    }

    closeAsk();
  }

  function discard() {
    clearTimeout(timer.current);
    pending.current = null;
  }

  const descriptionAssist: Assist =
    (assist === "working" && shownAsk?.selection === null) ||
    (assist === "landed" && stored?.status === "applied" && stored.redescribed)
      ? assist
      : "idle";

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key.toLowerCase() !== "j" || !(event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        openAsk();
      }}
    >
      <EditorHeader {...props} title={skill.name}>
        <span role="status" className="px-2 text-xs text-muted-foreground tabular-nums">
          {save.status === "saving"
            ? "Saving…"
            : save.status === "saved"
              ? "Saved"
              : save.status === "invalid"
                ? "Not saved"
                : ""}
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                aria-keyshortcuts={askShortcut === "⌘J" ? "Meta+J" : "Control+J"}
                disabled={working}
                onMouseDown={(event) => event.preventDefault()}
                onClick={openAsk}
              >
                <IconSparklesTwo aria-hidden="true" />
                Ask AI
              </Button>
            }
          />
          <TooltipContent>
            Rewrite the selection or the whole skill <Kbd>{askShortcut}</Kbd>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={working}
                aria-label={`Delete ${skill.name}`}
                onClick={() => setConfirmDelete(true)}
              >
                <IconTrashCan aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Delete skill</TooltipContent>
        </Tooltip>
      </EditorHeader>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex min-h-full flex-col">
          <article className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-14 pt-14 pb-12">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-4xl leading-tight font-semibold tracking-tight break-all outline-none"
            >
              {skill.name}
            </h2>
            <SkillMeta skill={skill} />
            <div
              data-slot="assist-field"
              data-assist={descriptionAssist === "idle" ? undefined : descriptionAssist}
              className="relative -mx-4 mb-1 rounded-2xl px-4 py-2"
            >
              <input
                data-slot="assist-field-input"
                aria-label="Description"
                aria-busy={descriptionAssist === "working" || undefined}
                aria-invalid={save.status === "invalid" || undefined}
                aria-describedby="skill-description-hint"
                readOnly={working}
                value={description}
                maxLength={skillDescriptionLimit}
                placeholder="Describe when Pi should use this skill"
                onChange={(event) => {
                  changeDescription(event.target.value);
                  schedule(event.target.value, content);
                }}
                onBlur={() => void flush()}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== "ArrowDown") return;
                  event.preventDefault();
                  editor.current?.focus();
                }}
                className="w-full bg-transparent text-lg text-foreground outline-none placeholder:text-muted-foreground/50"
              />
              <ComposerSparkles
                state={
                  descriptionAssist === "working"
                    ? "active"
                    : descriptionAssist === "landed"
                      ? "done"
                      : "idle"
                }
              />
            </div>
            <p
              id="skill-description-hint"
              className={`mb-8 text-xs ${save.status === "invalid" ? "text-destructive" : "text-muted-foreground"}`}
            >
              {save.status === "invalid"
                ? "Describe when Pi should use this skill. Chef saves once it has a description."
                : "Pi reads the description to decide when the skill applies."}
            </p>

            {save.status === "error" && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                {`Couldn’t save. ${save.message}`}
              </p>
            )}

            <MarkdownDocument
              ref={editor}
              defaultValue={document.content}
              assist={assist}
              onAsk={openAsk}
              askShortcut={askShortcut}
              autoFocus={document.content === ""}
              onChange={(next) => {
                if (next.length > skillContentLimit) {
                  setSave({
                    status: "error",
                    message: `Instructions are limited to ${skillContentLimit.toLocaleString("en-US")} characters.`,
                  });

                  return;
                }

                setContent(next);

                if (echo.current) {
                  echo.current = false;

                  return;
                }

                schedule(latestDescription.current, next);
              }}
              placeholder={`Write the instructions Pi follows. Type / for blocks, ${askShortcut} to ask AI.`}
              aria-label="Instructions"
            />
            <div
              aria-hidden="true"
              className="min-h-24 flex-1 cursor-text"
              onMouseDown={(event) => {
                event.preventDefault();
                editor.current?.focus("end");
              }}
            />
          </article>

          {shownAsk && (
            <div className="pointer-events-none sticky bottom-0 z-30 px-6 pb-6">
              <div className="pointer-events-auto mx-auto w-full max-w-2xl">
                <AskAiBar
                  subject="skill"
                  hint="It can read this skill’s files."
                  placeholder="What should change? For example: add a checklist for edge cases"
                  phase={phase}
                  instruction={job?.instruction ?? ""}
                  selection={shownAsk.selection}
                  project={null}
                  assistant={assistantChoice}
                  onAssistantChange={setAssistant}
                  onRun={(request) => void runAi(request)}
                  onStop={stopAi}
                  onDismissError={dismissError}
                  onUndo={undoAi}
                  onClose={closeAsk}
                />
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      <RemoveSkillDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        skill={skill}
        change={change}
        onRemoving={discard}
        onRemoved={onRemoved}
      />
    </div>
  );
}
