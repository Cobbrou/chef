import { IconCheckmark1 } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCheckmark1";
import { IconCloudDownload } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCloudDownload";
import { type InstalledSkill, type SkillsShSkill, SkillsSource } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@chef/ui/components/command";
import { Spinner } from "@chef/ui/components/spinner";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Match, Schema } from "effect";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { desktop, userMessage } from "../../../shared/api";
import { CommandError } from "../../../shared/ui/command-error";
import { type ChangeSkills, installedFrom } from "../lib/skills";

type Row =
  | { kind: "source"; id: string; source: string }
  | { kind: "skill"; id: string; skill: SkillsShSkill; installed: InstalledSkill | undefined };

type Search =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | { status: "error"; query: string; message: string }
  | { status: "ready"; query: string; skills: ReadonlyArray<SkillsShSkill> };

const searchDelay = 250;
const rowHeight = 52;

const installs = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

const isSkillsSource = Schema.is(SkillsSource);

// SAFETY: a typed repository, Git URL or owner/repo@skill keeps the manual install the search replaced; plain words are only searched.
const looksLikeSource = (query: string) =>
  isSkillsSource(query) &&
  (/^[\w.-]+\/[\w.-]+(@\S+)?$/.test(query) || /^(https?:|git@)/.test(query));

const steps: Partial<Record<string, (page: number) => number>> = {
  ArrowDown: () => 1,
  ArrowUp: () => -1,
  PageDown: (page) => page,
  PageUp: (page) => -page,
};

function SearchStatus({ search, onRetry }: { search: Search; onRetry(): void }) {
  return Match.value(search).pipe(
    Match.when({ status: "idle" }, () => (
      <>Type at least 2 characters to search skills.sh, or paste owner/repo.</>
    )),
    Match.when({ status: "loading" }, () => (
      <span role="status" className="flex items-center justify-center gap-2">
        <Spinner aria-hidden />
        Searching skills.sh…
      </span>
    )),
    Match.when({ status: "error" }, ({ message }) => (
      <span role="alert" className="flex flex-col items-center gap-2">
        {`Couldn’t search skills.sh. ${message}`}
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </span>
    )),
    Match.when({ status: "ready" }, ({ query }) => (
      <>{`No skills on skills.sh match “${query}”.`}</>
    )),
    Match.exhaustive,
  );
}

export function SkillsShCommand({
  open,
  onOpenChange,
  skills,
  change,
  onInstalled,
  onOpenSkill,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  skills: ReadonlyArray<InstalledSkill>;
  change: ChangeSkills;
  onInstalled(installed: InstalledSkill | undefined): void;
  onOpenSkill(skill: InstalledSkill): void;
}) {
  const [installing, setInstalling] = useState<string | null>(null);

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (installing === null) onOpenChange(next);
      }}
      title="Add from skills.sh"
      description="Search skills.sh, then install a skill for every project."
      className="sm:max-w-xl"
    >
      {open && (
        <SkillsShSearch
          skills={skills}
          change={change}
          installing={installing}
          setInstalling={setInstalling}
          onInstalled={(installed) => {
            onOpenChange(false);
            onInstalled(installed);
          }}
          onOpenSkill={(skill) => {
            onOpenChange(false);
            onOpenSkill(skill);
          }}
        />
      )}
    </CommandDialog>
  );
}

function SkillsShSearch({
  skills,
  change,
  installing,
  setInstalling,
  onInstalled,
  onOpenSkill,
}: {
  skills: ReadonlyArray<InstalledSkill>;
  change: ChangeSkills;
  installing: string | null;
  setInstalling(id: string | null): void;
  onInstalled(installed: InstalledSkill | undefined): void;
  onOpenSkill(skill: InstalledSkill): void;
}) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState("");
  const [installError, setInstallError] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, ReadonlyArray<SkillsShSkill>>());
  const trimmed = query.trim();
  const searchable = trimmed.length >= 2;

  useEffect(() => {
    if (!searchable) {
      setSearch({ status: "idle" });

      return;
    }

    const cached = cache.current.get(trimmed);

    if (cached) {
      setSearch({ status: "ready", query: trimmed, skills: cached });

      return;
    }

    let current = true;
    setSearch({ status: "loading", query: trimmed });

    const timer = setTimeout(() => {
      desktop.searchSkillsSh(trimmed).then(
        (results) => {
          cache.current.set(trimmed, results);

          if (current) setSearch({ status: "ready", query: trimmed, skills: results });
        },
        (cause: unknown) => {
          if (current) setSearch({ status: "error", query: trimmed, message: userMessage(cause) });
        },
      );
    }, searchDelay);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [trimmed, searchable, attempt]);

  const results = search.status === "ready" ? search.skills : [];

  const rows: ReadonlyArray<Row> = [
    ...(looksLikeSource(trimmed)
      ? [{ kind: "source" as const, id: `source:${trimmed}`, source: trimmed }]
      : []),
    ...results.map((skill) => ({
      kind: "skill" as const,
      id: skill.id,
      skill,
      installed: installedFrom(skills, skill),
    })),
  ];

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => list.current,
    estimateSize: () => rowHeight,
    overscan: 8,
    getItemKey: (index) => rows[index]?.id ?? index,
  });

  const activeIndex = Math.max(
    0,
    rows.findIndex((row) => row.id === active),
  );

  const firstId = rows[0]?.id ?? "";

  useEffect(() => {
    setActive(firstId);
    list.current?.scrollTo({ top: 0 });
  }, [firstId, search.status]);

  async function install(row: Row) {
    if (installing !== null) return;

    if (row.kind === "skill" && row.installed) {
      onOpenSkill(row.installed);

      return;
    }

    const source = row.kind === "source" ? row.source : `${row.skill.source}@${row.skill.skillId}`;
    const label = row.kind === "source" ? row.source : row.skill.name;

    setInstalling(row.id);
    setInstallError(undefined);

    await change({ type: "install-skill", source }).then(
      (catalog) => {
        setInstalling(null);
        toast.success(`Installed ${label}`);
        onInstalled(row.kind === "skill" ? installedFrom(catalog.skills, row.skill) : undefined);
      },
      (failure) => {
        setInstalling(null);
        setInstallError(userMessage(failure));
      },
    );
  }

  // SAFETY: the list only mounts the rows in view, so moving through it, and Enter, go by index rather than through cmdk, which can only see mounted rows.
  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || rows.length === 0) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[activeIndex];

      if (row) void install(row);

      return;
    }

    const step = steps[event.key];

    if (!step) return;
    event.preventDefault();
    const page = Math.max(1, Math.floor((list.current?.clientHeight ?? rowHeight) / rowHeight) - 1);
    const next = Math.min(rows.length - 1, Math.max(0, activeIndex + step(page)));
    setActive(rows[next]?.id ?? "");
    virtualizer.scrollToIndex(next, { align: "auto" });
  }

  return (
    <Command
      shouldFilter={false}
      value={active}
      onValueChange={setActive}
      onKeyDown={move}
      label="Search skills.sh"
    >
      <CommandInput
        value={query}
        onValueChange={(next) => {
          setQuery(next);
          setInstallError(undefined);
        }}
        disabled={installing !== null}
        placeholder="Search skills.sh…"
      />
      {installError && (
        <div className="px-1 pt-1">
          <CommandError message={installError} />
        </div>
      )}
      <CommandList ref={list} label="skills.sh skills" className="max-h-96">
        {rows.length === 0 && (
          <CommandEmpty>
            <SearchStatus search={search} onRetry={() => setAttempt((value) => value + 1)} />
          </CommandEmpty>
        )}
        {rows.length > 0 && (
          <div
            className="relative h-(--list-height) w-full"
            style={{ "--list-height": `${virtualizer.getTotalSize()}px` } as CSSProperties} // SAFETY: CSSProperties omits custom properties.
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index];

              if (!row) return null;
              const busy = installing === row.id;

              return (
                <CommandItem
                  key={item.key}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  value={row.id}
                  aria-busy={busy || undefined}
                  aria-setsize={rows.length}
                  aria-posinset={item.index + 1}
                  onSelect={() => void install(row)}
                  className="absolute inset-x-0 top-0 translate-y-(--row-start)"
                  style={{ "--row-start": `${item.start}px` } as CSSProperties} // SAFETY: CSSProperties omits custom properties.
                >
                  {row.kind === "source" ? (
                    <SourceRow source={row.source} busy={busy} />
                  ) : (
                    <SkillRow skill={row.skill} installed={row.installed} busy={busy} />
                  )}
                </CommandItem>
              );
            })}
          </div>
        )}
      </CommandList>
      {search.status === "ready" && rows.length > 0 && (
        <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
          {`${results.length} ${results.length === 1 ? "skill" : "skills"} · ↑↓ to move, Enter to install`}
        </p>
      )}
    </Command>
  );
}

function SourceRow({ source, busy }: { source: string; busy: boolean }) {
  return (
    <>
      {busy ? <Spinner aria-hidden /> : <IconCloudDownload aria-hidden="true" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{busy ? `Installing ${source}…` : `Install ${source}`}</span>
        <span className="truncate text-xs text-muted-foreground">
          owner/repo installs every skill in it; owner/repo@skill installs one.
        </span>
      </span>
    </>
  );
}

function SkillRow({
  skill,
  installed,
  busy,
}: {
  skill: SkillsShSkill;
  installed: InstalledSkill | undefined;
  busy: boolean;
}) {
  return (
    <>
      {busy ? (
        <Spinner aria-hidden />
      ) : installed ? (
        <IconCheckmark1 aria-hidden="true" />
      ) : (
        <IconCloudDownload aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{skill.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          {`${skill.source} · ${installs.format(skill.installs)} ${skill.installs === 1 ? "install" : "installs"}`}
        </span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {busy ? "Installing…" : installed ? "Installed · Open" : "Install"}
      </span>
    </>
  );
}
