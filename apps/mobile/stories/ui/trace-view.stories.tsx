import type { Meta, StoryObj } from "@storybook/react-native-web-vite";
import { expect, fn } from "storybook/test";

import {
  EarlierStepsView,
  TraceBlockView,
  TraceNoteView,
  TraceStepView,
  WorkTraceView,
} from "../../src/ui/trace-view";

const showEarlier = fn();

const meta = {
  title: "UI/Work trace",
  component: WorkTraceView,
  args: { outcome: "ended", label: "Worked for 2m", open: false, onToggle: fn() },
} satisfies Meta<typeof WorkTraceView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Finished: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Worked for 2m/ }));
    await expect(args.onToggle).toHaveBeenCalled();
  },
};

export const Working: Story = {
  args: { outcome: "working", label: "Reading scale.ts · 0:12" },
};

export const Waiting: Story = { args: { outcome: "waiting", label: "Waiting for your approval" } };

export const Failed: Story = { args: { outcome: "failed", label: "Failed after 40s" } };

export const Earlier: Story = {
  render: () => <EarlierStepsView count={8} onShow={showEarlier} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show 8 earlier steps" }));
    await expect(showEarlier).toHaveBeenCalled();
  },
};

export const Open: Story = {
  args: {
    open: true,
    children: (
      <>
        <TraceStepView title="Thought" summary="The parser reads text" icon="reasoning">
          <TraceNoteView selectable>The parser reads text, not numbers.</TraceNoteView>
        </TraceStepView>
        <TraceStepView title="Ran the tests" summary="bun run test" icon="terminal" state="failed">
          <TraceBlockView label="Command" text="bun run test" />
          <TraceBlockView label="Error" text="1 test failed" />
        </TraceStepView>
        <TraceStepView title="Editing scale.ts" icon="file-edit" state="active">
          <TraceNoteView>Not finished yet</TraceNoteView>
        </TraceStepView>
      </>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText("1 test failed")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: /Ran the tests/ }));
    await expect(canvas.getByText("1 test failed")).toBeVisible();
  },
};
