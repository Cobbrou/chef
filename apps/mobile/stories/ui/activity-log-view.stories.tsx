import type { Meta, StoryObj } from "@storybook/react-native-web-vite";
import { expect, fn } from "storybook/test";

import { ActivityLogView } from "../../src/ui/activity-log-view";
import { WorkTraceView } from "../../src/ui/trace-view";
import { LearnedView, MarkerView } from "../../src/ui/transcript-view";

const meta = {
  title: "UI/Activity log",
  component: ActivityLogView,
  args: {
    children: (
      <>
        <WorkTraceView outcome="ended" label="Worked for 2m" open={false} onToggle={fn()} />
        <MarkerView icon="info">Chef restarted the agent.</MarkerView>
        <LearnedView label="Remembered" summary="Use bun to run the tests" onPress={fn()} />
      </>
    ),
  },
} satisfies Meta<typeof ActivityLogView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AgentWork: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Agent work")).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Worked for 2m/ })).toBeVisible();
  },
};
