import type { MarketplaceCategory } from "@chef/domain";
import { Button } from "@chef/ui/components/button";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { EntrySection } from "./MarketplaceLayout";

type Categorized = { readonly slug: string; readonly category: string };

const previewed = 6;

export function CategorizedEntries<Entry extends Categorized>({
  section,
  categories,
  selected,
  entries,
  children,
}: {
  section: "agents" | "skills";
  categories: ReadonlyArray<MarketplaceCategory>;
  selected: string | undefined;
  entries: ReadonlyArray<Entry>;
  children(entry: Entry): ReactNode;
}) {
  const groups = categories
    .map((category) => ({
      ...category,
      entries: entries.filter((entry) => entry.category === category.slug),
    }))
    .filter((group) => group.entries.length > 0);

  const current = groups.find((group) => group.slug === selected);
  const to = `/marketplace/${section}` as const;

  return (
    <>
      <nav aria-label="Categories" className="flex flex-wrap gap-1.5">
        {[{ slug: undefined, label: "All", entries }, ...groups].map((group) => {
          const active = group.slug === current?.slug;

          return (
            <Button
              key={group.slug ?? "all"}
              variant={active ? "secondary" : "outline"}
              size="sm"
              aria-current={active ? "true" : undefined}
              render={<Link to={to} search={group.slug ? { category: group.slug } : {}} replace />}
            >
              {group.label}
              <span className="text-muted-foreground tabular-nums">{group.entries.length}</span>
            </Button>
          );
        })}
      </nav>
      {(current ? [current] : groups).map((group) => {
        const more = !current && group.entries.length > previewed;

        return (
          <EntrySection
            key={group.slug}
            title={group.label}
            count={group.entries.length}
            action={
              more && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`See all ${group.label}`}
                  render={<Link to={to} search={{ category: group.slug }} replace />}
                >
                  See all
                </Button>
              )
            }
          >
            {(more ? group.entries.slice(0, previewed) : group.entries).map(children)}
          </EntrySection>
        );
      })}
    </>
  );
}
