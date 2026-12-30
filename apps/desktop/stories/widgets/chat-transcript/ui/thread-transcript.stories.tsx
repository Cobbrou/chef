import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent } from "storybook/test";

import { ThoughtView } from "../../../../src/renderer/widgets/chat-transcript/ui/AgentTracesView";
import { AnswerThoughtsView } from "../../../../src/renderer/widgets/chat-transcript/ui/ThoughtsPeekView";
import { Message } from "../../../../src/renderer/widgets/chat-transcript/ui/thread-transcript";

const meta = {
  title: "Chat transcript/Message",
  component: Message,
  decorators: [
    (Story) => (
      <div className="w-xl">
        <Story />
      </div>
    ),
  ],
  args: {
    from: "assistant",
    label: "Chef",
    children: <p className="text-body">The sidebar keeps its scroll position now.</p>,
  },
} satisfies Meta<typeof Message>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Assistant: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("article", { name: "Chef message" })).toBeVisible();
  },
};

export const User: Story = {
  args: {
    from: "user",
    label: "You",
    children: <p className="text-body">Keep the sidebar where it was.</p>,
  },
};

export const WithThoughts: Story = {
  args: {
    thoughts: (
      <AnswerThoughtsView>
        <ThoughtView text="The position lives in one store." />
      </AnswerThoughtsView>
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show thoughts" }));
    await expect(await screen.findByRole("dialog", { name: "Agent thoughts" })).toHaveTextContent(
      "The position lives in one store.",
    );
  },
};
