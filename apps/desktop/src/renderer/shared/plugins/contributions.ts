import type { InstalledPlugin } from "@chef/domain";
import type {
  ButtonPlace,
  ButtonPlaces,
  ChefApp,
  Mission,
  MissionBadge,
  PluginButton,
  PluginMissionTab,
  PluginPage,
  PluginSection,
  PluginToolCard,
  SectionPlace,
} from "@chef/plugin-sdk/app";
import type { ComponentType, ReactNode } from "react";

type Owned<Part> = Part & {
  readonly key: string;
  readonly pluginId: string;
  readonly pluginName: string;
  onFailure(cause: unknown): void;
};

export type AddedPage = Owned<PluginPage> & { readonly path: string };

export type AddedMissionTab = Owned<PluginMissionTab> & { readonly plugin: InstalledPlugin };

export type AddedToolCard = PluginToolCard & {
  readonly pluginName: string;
  onFailure(cause: unknown): void;
};

export type AddedButton<Place extends ButtonPlace> = Owned<PluginButton<ButtonPlaces[Place]>>;

type AddedButtons = { readonly [Place in ButtonPlace]: ReadonlyArray<AddedButton<Place>> };

export type AddedSection = Owned<PluginSection>;

type AddedSections = Readonly<Record<SectionPlace, ReadonlyArray<AddedSection>>>;

export type AddedMissionBadge = Owned<{ readonly id: string; readonly title: string }> & {
  readonly Reading: ComponentType<{
    mission: Mission;
    children(badge: MissionBadge): ReactNode;
  }>;
};

export type Additions = {
  readonly pages: ReadonlyArray<AddedPage>;
  readonly missionTabs: ReadonlyArray<AddedMissionTab>;
  readonly toolCards: ReadonlyArray<AddedToolCard>;
  readonly missionBadges: ReadonlyArray<AddedMissionBadge>;
  readonly buttons: AddedButtons;
  readonly sections: AddedSections;
};

export const noAdditions: Additions = {
  pages: [],
  missionTabs: [],
  toolCards: [],
  missionBadges: [],
  buttons: { composer: [], "mission-header": [], "mission-menu": [], "message-menu": [] },
  sections: { sidebar: [], settings: [] },
};

const buttonSummaries: Record<ButtonPlace, (label: string) => string> = {
  composer: (label) => `Adds the button “${label}” to the message composer`,
  "mission-header": (label) => `Adds the button “${label}” to the mission header`,
  "mission-menu": (label) => `Adds “${label}” to the menu of missions`,
  "message-menu": (label) => `Adds “${label}” to the menu of messages`,
};

const sectionSummaries: Record<SectionPlace, (title: string) => string> = {
  sidebar: (title) => `Adds the section “${title}” to the sidebar`,
  settings: (title) => `Adds the section “${title}” to its page in Settings`,
};

function checkPlace(kind: string, place: string, places: object): void {
  if (!Object.hasOwn(places, place))
    throw new Error(
      `Chef has no place for ${kind} called "${place}". It has ${Object.keys(places).join(", ")}.`,
    );
}

const partId = /^[a-z0-9][a-z0-9-]*$/;

const ownPath = (page: { readonly pluginId: string; readonly id: string }) =>
  `/plugins/${page.pluginId}/${page.id}`;

export class Contributions {
  private readonly pages: AddedPage[] = [];
  private readonly missionTabs: AddedMissionTab[] = [];
  private readonly toolCards: AddedToolCard[] = [];
  private readonly buttons: { [Place in ButtonPlace]: AddedButton<Place>[] } = {
    composer: [],
    "mission-header": [],
    "mission-menu": [],
    "message-menu": [],
  };
  private readonly missionBadges: AddedMissionBadge[] = [];
  private readonly sections: Record<SectionPlace, AddedSection[]> = { sidebar: [], settings: [] };

  private readonly taken = new Map<string, string>();

  constructor(
    private readonly plugin: InstalledPlugin,
    private readonly onFailure: (part: string, cause: unknown) => void,
  ) {}

  get additions(): Additions {
    return {
      pages: this.pages,
      missionTabs: this.missionTabs,
      toolCards: this.toolCards,
      missionBadges: this.missionBadges,
      buttons: this.buttons,
      sections: this.sections,
    };
  }

  get summaries(): ReadonlyArray<string> {
    return [...this.taken.values()];
  }

  private own<Part extends { readonly id: string }>(
    point: string,
    part: Part,
    summary: string,
  ): Owned<Part> {
    const name = `${point} "${part.id}"`;

    if (!partId.test(part.id))
      throw new Error(`${name} needs an id made of lowercase letters, digits and "-".`);

    this.take(name, summary);

    return {
      ...part,
      key: `${this.plugin.id}/${part.id}`,
      pluginId: this.plugin.id,
      pluginName: this.plugin.name,
      onFailure: (cause) => this.onFailure(name, cause),
    };
  }

  private take(name: string, summary: string): void {
    if (this.taken.has(name)) throw new Error(`${name} is added twice.`);
    this.taken.set(name, summary);
  }

  readonly api: Pick<
    ChefApp,
    "page" | "missionTab" | "toolCard" | "button" | "section" | "missionBadge"
  > = {
    page: (page) => {
      if (page.address !== undefined && !partId.test(page.address))
        throw new Error(
          `The address of page "${page.id}" can only have lowercase letters, digits and "-".`,
        );

      const added = this.own("page", page, `Adds the page “${page.title}”`);

      this.pages.push({ ...added, path: ownPath(added) });
    },

    missionTab: (tab) =>
      void this.missionTabs.push({
        ...this.own("tab", tab, `Adds the mission tab “${tab.title}”`),
        plugin: this.plugin,
      }),

    toolCard: (card) => {
      const name = `tool card "${card.tool}"`;

      this.take(name, `Draws a card for the tool “${card.tool}” in conversations`);
      this.toolCards.push({
        ...card,
        pluginName: this.plugin.name,
        onFailure: (cause) => this.onFailure(name, cause),
      });
    },

    button: (place, button) => {
      checkPlace("buttons", place, buttonSummaries);

      const added: AddedButton<typeof place>[] = this.buttons[place];

      added.push(this.own(`${place} button`, button, buttonSummaries[place](button.label)));
    },

    section: (place, section) => {
      checkPlace("sections", place, sectionSummaries);
      this.sections[place].push(
        this.own(`${place} section`, section, sectionSummaries[place](section.title)),
      );
    },

    missionBadge: (badge) => {
      const { id, title } = badge;
      const added = this.own("mission badge", { id, title }, `Shows “${title}” on missions`);
      let reported = false;

      this.missionBadges.push({
        ...added,
        onFailure: (cause) => {
          if (!reported) added.onFailure(cause);
          reported = true;
        },
        Reading: ({ mission, children }) => {
          const shown = badge.useBadge(mission);

          return shown && children(shown);
        },
      });
    },
  };
}

function withAddresses(
  pages: ReadonlyArray<AddedPage>,
  chefPaths: ReadonlySet<string>,
): ReadonlyArray<AddedPage> {
  const taken = new Set(chefPaths);

  return pages.map((page) => {
    const path = `/${page.address}`;

    if (page.address === undefined || taken.has(path)) return page;
    taken.add(path);

    return { ...page, path };
  });
}

export const mergeAdditions = (
  all: ReadonlyArray<Additions>,
  chefPaths: ReadonlySet<string>,
): Additions => ({
  pages: withAddresses(
    all.flatMap(({ pages }) => pages),
    chefPaths,
  ),
  missionTabs: all.flatMap(({ missionTabs }) => missionTabs),
  toolCards: all.flatMap(({ toolCards }) => toolCards),
  missionBadges: all.flatMap(({ missionBadges }) => missionBadges),
  buttons: {
    composer: all.flatMap(({ buttons }) => buttons.composer),
    "mission-header": all.flatMap(({ buttons }) => buttons["mission-header"]),
    "mission-menu": all.flatMap(({ buttons }) => buttons["mission-menu"]),
    "message-menu": all.flatMap(({ buttons }) => buttons["message-menu"]),
  },
  sections: {
    sidebar: all.flatMap(({ sections }) => sections.sidebar),
    settings: all.flatMap(({ sections }) => sections.settings),
  },
});

export function press<Place extends ButtonPlace>(
  button: AddedButton<Place>,
  context: ButtonPlaces[Place],
): void {
  void (async () => button.onPress(context))().catch(button.onFailure);
}
