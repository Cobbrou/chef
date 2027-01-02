import type { Meta, StoryObj } from "@storybook/react-native-web-vite";

import { HeldMessageView } from "../../src/ui/held-messages-view";

const meta = {
  title: "UI/Held messages",
  component: HeldMessageView,
  args: { prompt: "Also check the empty state" },
} satisfies Meta<typeof HeldMessageView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const One: Story = {};

export const Two: Story = {
  render: (args) => (
    <>
      <HeldMessageView {...args} />
      <HeldMessageView prompt="Then open a pull request with screenshots of every screen" />
    </>
  ),
};
