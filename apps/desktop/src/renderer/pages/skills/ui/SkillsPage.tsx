import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconCloudDownload } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCloudDownload";
import { IconLoader } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconLoader";
import { IconMagnifyingGlass } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconMagnifyingGlass";
import { IconPlusSmall } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusSmall";
import { IconSparklesTwo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconSparklesTwo";
import type { InstalledSkill, SkillCatalog } from "@chef/domain";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@chef/ui/components/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@chef/ui/components/input-group";
import { Kbd } from "@chef/ui/components/kbd";
import { ScrollArea } from "@chef/ui/components/scroll-area";
import { Skeleton } from "@chef/ui/components/skeleton";
import { Spinner } from "@chef/ui/components/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@chef/ui/components/tooltip";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { desktop, useDesktopState, userMessage } from "../../../shared/api";
import { type ChangeSkills, matches } from "../lib/skills";
import { NewSkillDialog } from "./NewSkillDialog";
import { SkillEditor } from "./SkillEditor";
import { SkillsShCommand } from "./SkillsShCommand";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; catalog: SkillCatalog };

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function SkillRow({
  skill,
  selected,
  improving,
  focusable,
  onSelect,
}: {
  skill: InstalledSkill;
  selected: boolean;
  improving: boolean;
  focusable: boolean;
  onSelect(): void;
}) {
  return (
    <li>
      <button
        type="button"
        data-skill-row={skill.name}
        aria-current={selected || undefined}
        tabIndex={focusable ? 0 : -1}
        onClick={onSelect}
        className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-muted hover:bg-muted/60 motion-safe:transition-colors motion-safe:duration-150"
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{skill.name}</span>
          {improving && (
            <span className="flex shrink-0 self-center text-muted-foreground">
              <span className="sr-only">AI working</span>
              <span aria-hidden="true" className="flex motion-reduce:hidden">
                <Spinner className="size-3.5" />
              </span>
              <IconLoader aria-hidden="true" className="hidden size-3.5 motion-reduce:block" />
            </span>
          )}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {skill.description || "No description"}
        </span>
      </button>
    </li>
  );
}

export function SkillsPage() {
  const { view } = useDesktopState();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [updatingAll, setUpdatingAll] = useState(false);
  const filter = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const snapshot = view.status === "ready" ? view.snapshot : undefined;

  const refresh = useCallback(() => {
    desktop.skillCatalog().then(
      (catalog) => setLoad({ status: "ready", catalog }),
      (cause: unknown) => setLoad({ status: "error", message: userMessage(cause) }),
    );
  }, []);

  useEffect(() => {
    if (view.status === "ready") refresh();
  }, [view.status, refresh]);

  const change: ChangeSkills = useCallback(async (command) => {
    const catalog = await desktop.changeSkills(command);

    setLoad({ status: "ready", catalog });

    return catalog;
  }, []);

  useEffect(() => {
    function focusFilter(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      filter.current?.focus();
    }

    window.addEventListener("keydown", focusFilter);

    return () => window.removeEventListener("keydown", focusFilter);
  }, []);

  const catalog = load.status === "ready" ? load.catalog : null;
  const skills = catalog?.skills ?? [];
  const cliMissing = catalog?.skillsCli === "missing";
  const needle = query.trim();
  const visible = needle ? skills.filter((skill) => matches(skill, needle)) : skills;
  const local = visible.filter((skill) => skill.source.type === "local");
  const installed = visible.filter((skill) => skill.source.type === "skills.sh");
  const updatable = skills.filter((skill) => skill.source.type === "skills.sh");
  const selected = skills.find((skill) => skill.name === selectedName);
  const open = selected !== undefined;
  const shown = [...local, ...installed];
  const focusName =
    selectedName && shown.some((skill) => skill.name === selectedName)
      ? selectedName
      : shown[0]?.name;

  const improving = new Set(
    snapshot?.skillAssists.flatMap((assist) => (assist.status === "working" ? [assist.name] : [])),
  );

  function select(name: string) {
    setSelectedName(name);
    requestAnimationFrame(() => {
      if (window.matchMedia("(min-width: 64rem)").matches) return;
      detailHeading.current?.focus();
    });
  }

  function close() {
    const name = selectedName;
    setSelectedName(null);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-skill-row="${CSS.escape(name ?? "")}"]`)?.focus(),
    );
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && selectedName) {
      event.preventDefault();
      close();

      return;
    }

    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-skill-row]") ?? []);
    const at = rows.findIndex((row) => row === document.activeElement);

    if (at === -1 || rows.length === 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? rows.length - 1
          : Math.min(rows.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)));

    rows[next]?.focus();
    rows[next]?.scrollIntoView({ block: "nearest" });
  }

  async function updateAll() {
    setUpdatingAll(true);

    try {
      await change({ type: "update-skills", names: updatable.map((skill) => skill.name) });

      toast.success("Skills from skills.sh are up to date");
    } catch (failure) {
      toast.error(userMessage(failure));
      refresh();
    } finally {
      setUpdatingAll(false);
    }
  }

  function group(id: string, title: string, items: ReadonlyArray<InstalledSkill>, empty: string) {
    return (
      <section aria-labelledby={id}>
        <h2
          id={id}
          className="mb-1 flex min-h-6 items-center gap-1.5 px-2.5 text-xs font-medium text-muted-foreground"
        >
          <span className="truncate">{title}</span>
          <span className="tabular-nums">{items.length}</span>
          {id === "skills-group-installed" && updatable.length > 0 && (
            <Button
              variant="ghost"
              size="xs"
              className="ms-auto"
              disabled={updatingAll || cliMissing}
              aria-busy={updatingAll || undefined}
              onClick={() => void updateAll()}
            >
              {updatingAll ? (
                <Spinner aria-hidden />
              ) : (
                <IconArrowRotateClockwise aria-hidden="true" />
              )}
              {updatingAll ? "Updating…" : "Update all"}
            </Button>
          )}
        </h2>
        {items.length > 0 ? (
          <ul aria-label={title} className="flex flex-col gap-px">
            {items.map((skill) => (
              <SkillRow
                key={skill.directory}
                skill={skill}
                selected={open && skill.name === selectedName}
                improving={improving.has(skill.name)}
                focusable={skill.name === focusName}
                onSelect={() => select(skill.name)}
              />
            ))}
          </ul>
        ) : (
          <p className="px-2.5 py-1 text-xs text-muted-foreground">{empty}</p>
        )}
      </section>
    );
  }

  const addFromSkillsSh = (compact: boolean) => {
    const button = compact ? (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Add from skills.sh"
        disabled={!catalog || cliMissing}
        onClick={() => setAdding(true)}
      >
        <IconCloudDownload aria-hidden="true" />
      </Button>
    ) : (
      <Button
        variant="outline"
        size="sm"
        disabled={!catalog || cliMissing}
        onClick={() => setAdding(true)}
      >
        <IconCloudDownload aria-hidden="true" />
        Add from skills.sh
      </Button>
    );

    return compact ? (
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent>Add from skills.sh</TooltipContent>
      </Tooltip>
    ) : (
      button
    );
  };

  const newSkill = (compact: boolean) => {
    const button = compact ? (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="New skill"
        disabled={!catalog}
        onClick={() => setCreating(true)}
      >
        <IconPlusSmall aria-hidden="true" />
      </Button>
    ) : (
      <Button size="sm" disabled={!catalog} onClick={() => setCreating(true)}>
        <IconPlusSmall aria-hidden="true" />
        New skill
      </Button>
    );

    return compact ? (
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent>New skill</TooltipContent>
      </Tooltip>
    ) : (
      button
    );
  };

  return (
    <div className="flex min-h-0 flex-1">
      <section
        aria-labelledby="skills-title"
        className={`min-h-0 w-full shrink-0 flex-col border-border/60 lg:flex lg:w-72 lg:border-e xl:w-80 ${open ? "hidden" : "flex"}`}
      >
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 ps-4 pe-2">
          <h1 id="skills-title" className="text-sm font-semibold">
            Skills
          </h1>
          <span className="flex items-center gap-0.5">
            {addFromSkillsSh(true)}
            {newSkill(true)}
          </span>
        </header>
        <div className="px-3 pb-2">
          <InputGroup>
            <InputGroupAddon>
              <IconMagnifyingGlass aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              ref={filter}
              type="search"
              aria-label="Filter skills by name or description"
              placeholder="Filter"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  setQuery("");
                } else if (event.key === "ArrowDown") {
                  event.preventDefault();
                  document.querySelector<HTMLElement>("[data-skill-row][tabindex='0']")?.focus();
                }
              }}
            />
            <InputGroupAddon align="inline-end">
              <Kbd>/</Kbd>
            </InputGroupAddon>
          </InputGroup>
        </div>
        {cliMissing && (
          <p role="note" className="px-4 pb-2 text-xs text-pretty text-muted-foreground">
            skills.sh actions are unavailable: installing and updating need npx, which comes with
            Node.js. Local skills still work.
          </p>
        )}
        <ScrollArea className="min-h-0 flex-1">
          <div className="px-1.5 pt-2 pb-6">
            {load.status === "error" ? (
              <div className="px-1.5">
                <Alert variant="destructive">
                  <AlertTitle>Couldn’t load skills</AlertTitle>
                  <AlertDescription>{load.message}</AlertDescription>
                  <AlertAction>
                    <Button type="button" variant="outline" size="sm" onClick={refresh}>
                      Try again
                    </Button>
                  </AlertAction>
                </Alert>
              </div>
            ) : load.status === "loading" ? (
              <div
                aria-busy="true"
                aria-label="Loading skills"
                className="flex flex-col gap-3 px-2.5"
              >
                {[0, 1, 2].map((index) => (
                  <div key={index} className="flex flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-32" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                ))}
              </div>
            ) : needle && shown.length === 0 ? (
              <p className="px-2.5 py-1 text-sm text-pretty text-muted-foreground">
                {`Nothing matches “${needle}”.`}
              </p>
            ) : (
              <div ref={list} onKeyDown={move} className="flex flex-col gap-5">
                {group(
                  "skills-group-local",
                  "Your skills",
                  local,
                  needle ? "None match." : "Create one to teach Pi your way of working.",
                )}
                {group(
                  "skills-group-installed",
                  "From skills.sh",
                  installed,
                  needle ? "None match." : "Add one to reuse the community’s skills.",
                )}
              </div>
            )}
          </div>
        </ScrollArea>
      </section>

      <section
        aria-label="Skill editor"
        className={`min-w-0 flex-1 flex-col ${open ? "flex" : "hidden lg:flex"}`}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || isTyping(event.target) || event.defaultPrevented) return;
          event.preventDefault();
          close();
        }}
      >
        {open ? (
          <SkillEditor
            key={selected.directory}
            skill={selected}
            cliDisabled={cliMissing}
            change={change}
            headingRef={detailHeading}
            onClose={close}
            onRemoved={() => setSelectedName(null)}
            onExternalChange={refresh}
          />
        ) : (
          catalog && (
            <div className="flex flex-1 items-center justify-center p-8">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IconSparklesTwo />
                  </EmptyMedia>
                  <EmptyTitle>
                    {skills.length === 0 ? "Teach Pi your first skill" : "Pick a skill to open it"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {`Skills are instructions Pi loads when a task needs them, in every project. Mention one with / in the composer. Stored in ${catalog.directory}.`}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <div className="flex flex-wrap justify-center gap-2">
                    {newSkill(false)}
                    {addFromSkillsSh(false)}
                  </div>
                </EmptyContent>
              </Empty>
            </div>
          )
        )}
      </section>

      <NewSkillDialog
        open={creating}
        onOpenChange={setCreating}
        change={change}
        onCreated={(_, name) => {
          setQuery("");
          setSelectedName(name);
        }}
      />
      <SkillsShCommand
        open={adding}
        onOpenChange={setAdding}
        skills={skills}
        change={change}
        onInstalled={(skill) => {
          if (!skill) return;
          setQuery("");
          select(skill.name);
        }}
        onOpenSkill={(skill) => {
          setQuery("");
          select(skill.name);
        }}
      />
    </div>
  );
}
