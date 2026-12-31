import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";

import {
  AiFindingCardView,
  DismissFindingView,
  FindingDetailView,
  FindingEvidenceView,
} from "../../../../src/renderer/pages/contributions/ui/AiFindingCardView";

const dismiss = fn();

const meta = {
  title: "Contributions/AI finding card",
  component: AiFindingCardView,
  args: {
    severity: "blocker",
    state: "confirmed",
    title: "Importing the cache empties it",
    place: "src/cache.ts:2",
    published: false,
    selected: true,
    onSelectedChange: fn(),
    onOpenFile: fn(),
    children: (
      <>
        <FindingDetailView
          label="Suggestion"
          text="Clear the cache from the function that invalidates it."
        />
        <FindingEvidenceView command="node --test cache.test.ts" output="not ok 1" />
        <DismissFindingView title="Importing the cache empties it" onDismiss={dismiss} />
      </>
    ),
  },
} satisfies Meta<typeof AiFindingCardView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Confirmed: Story = {
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByRole("article", { name: "Blocker: Importing the cache empties it" }),
    ).toHaveTextContent("node --test cache.test.ts");

    await userEvent.click(canvas.getByRole("checkbox"));
    await expect(args.onSelectedChange).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Open src/cache.ts:2" }));
    await expect(args.onOpenFile).toHaveBeenCalledOnce();
    await userEvent.click(
      canvas.getByRole("button", { name: "Dismiss Importing the cache empties it" }),
    );

    await expect(dismiss).toHaveBeenCalledOnce();
  },
};

export const Unverified: Story = {
  args: {
    severity: "major",
    state: "unverified",
    children: (
      <FindingDetailView
        label="Why it wasn’t checked"
        text="The tests need a network connection."
      />
    ),
  },
};

export const Published: Story = { args: { severity: "minor", published: true } };

export const Dismissed: Story = {
  args: {
    state: "dismissed",
    selected: undefined,
    onSelectedChange: undefined,
    children: <FindingDetailView label="Why it was dismissed" text="It warms the counter." />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    await expect(canvas.getByText("It warms the counter.")).toBeVisible();
  },
};

export const OnItsLine: Story = {
  args: { selected: undefined, onSelectedChange: undefined, onOpenFile: undefined },
};
