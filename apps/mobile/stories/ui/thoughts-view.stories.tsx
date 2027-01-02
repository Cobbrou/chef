import type { Meta, StoryObj } from "@storybook/react-native-web-vite";
import { expect, fn, screen } from "storybook/test";

import { ThoughtsSheetView, ThoughtsView, TypingBubbleView } from "../../src/ui/thoughts-view";
import { TraceBlockView, TraceNoteView, TraceStepView } from "../../src/ui/trace-view";

const close = fn();

const meta = {
  title: "UI/Thoughts",
  component: TypingBubbleView,
  args: { working: "Bug Fixer is working: Reading scale.ts", onPress: fn() },
} satisfies Meta<typeof TypingBubbleView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Typing: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Bug Fixer is working: Reading scale.ts. Show thoughts",
      }),
    );

    await expect(args.onPress).toHaveBeenCalled();
  },
};

export const Opened: Story = {
  render: () => (
    <ThoughtsSheetView open onClose={close}>
      <ThoughtsView label="Worked for 2m">
        <TraceNoteView>The parser reads text, so the test has to pass a string.</TraceNoteView>
        <TraceStepView title="Ran a command" summary="bun test scale" icon="terminal">
          <TraceBlockView label="Output" text="12 tests passed" />
        </TraceStepView>
      </ThoughtsView>
    </ThoughtsSheetView>
  ),
  play: async ({ userEvent }) => {
    await expect(await screen.findByText(/The parser reads text/)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    await expect(close).toHaveBeenCalled();
  },
};

export const GettingStarted: Story = {
  render: () => <ThoughtsSheetView open onClose={fn()} />,
};
