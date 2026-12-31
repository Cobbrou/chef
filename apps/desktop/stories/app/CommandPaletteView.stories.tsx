import { IconArchive } from "@pixilui/icons/react/archive";
import { IconChat } from "@pixilui/icons/react/chat";
import { IconEdit } from "@pixilui/icons/react/edit";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import {
  CommandPaletteGroupView,
  CommandPaletteItemView,
  CommandPaletteSearchView,
  CommandPaletteView,
} from "../../src/renderer/app/CommandPaletteView";

const archive = fn();

const meta = {
  title: "App/Command palette",
  component: CommandPaletteView,
  subcomponents: { CommandPaletteGroupView, CommandPaletteItemView, CommandPaletteSearchView },
  argTypes: { open: { control: false } },
  args: { open: true, onOpenChange: fn() },
} satisfies Meta<typeof CommandPaletteView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Suggestions: Story = {
  args: {
    children: (
      <CommandPaletteSearchView query="" onQueryChange={fn()}>
        <CommandPaletteGroupView heading="This mission">
          <CommandPaletteItemView
            value="rename"
            label="Rename"
            icon={<IconEdit aria-hidden="true" />}
            onSelect={fn()}
          />
          <CommandPaletteItemView
            value="archive"
            label="Archive"
            icon={<IconArchive aria-hidden="true" />}
            onSelect={archive}
          />
        </CommandPaletteGroupView>
        <CommandPaletteGroupView heading="Missions">
          <CommandPaletteItemView
            value="shelves"
            label="Sort the shelves"
            detail="Pantry"
            icon={<IconChat aria-hidden="true" />}
            onSelect={fn()}
          />
        </CommandPaletteGroupView>
      </CommandPaletteSearchView>
    ),
  },
  play: async () => {
    const field = await screen.findByRole("combobox", { name: "Search commands" });

    await expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(archive).toHaveBeenCalledOnce();
  },
};

export const NoResults: Story = {
  args: {
    children: <CommandPaletteSearchView query="forgotten" onQueryChange={fn()} />,
  },
  play: async () => {
    await expect(await screen.findByText("No results for “forgotten”")).toBeInTheDocument();
  },
};
