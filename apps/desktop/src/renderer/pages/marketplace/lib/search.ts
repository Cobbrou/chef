import { MarketplaceSlug } from "@chef/domain";
import { Option, Schema } from "effect";

export type SectionSearch = { view?: "installed"; category?: string };

const decodeSlug = Schema.decodeUnknownOption(MarketplaceSlug);

export function validateSectionSearch(search: {
  view?: unknown;
  category?: unknown;
}): SectionSearch {
  if (search.view === "installed") return { view: "installed" };

  return Option.match(decodeSlug(search.category), {
    onNone: () => ({}),
    onSome: (category) => ({ category }),
  });
}
