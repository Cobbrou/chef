import { Button } from "@chef/ui/components/button";
import { Speck, type SpeckState } from "@chef/ui/components/speck";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor } from "storybook/test";

const meta = {
  title: "Primitives/Speck",
  component: Speck,
  args: { state: "idle", label: "Idle" },
  argTypes: {
    state: { control: "select", options: ["idle", "busy", "unread", "attention"] },
  },
} satisfies Meta<typeof Speck>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const states: ReadonlyArray<{ state: SpeckState; label: string }> = [
  { state: "idle", label: "Idle" },
  { state: "busy", label: "Working" },
  { state: "unread", label: "Finished since you last looked" },
  { state: "attention", label: "Waiting for your approval" },
];

const turning = (element: Element) =>
  element
    .getAnimations({ subtree: true })
    .some((animation) => animation instanceof CSSAnimation && animation.playState === "running");

export const States: Story = {
  render: () => (
    <ul className="flex flex-col gap-2 text-xs">
      {states.map(({ state, label }) => (
        <li key={state} className="flex items-center gap-2">
          <Speck state={state} label={label} />
          {label}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    const unread = canvas.getByRole("img", { name: "Finished since you last looked" });
    const attention = canvas.getByRole("img", { name: "Waiting for your approval" });

    await expect(turning(canvas.getByRole("img", { name: "Working" }))).toBe(true);
    await expect(turning(canvas.getByRole("img", { name: "Idle" }))).toBe(false);
    await expect(turning(unread)).toBe(false);
    await expect(turning(attention)).toBe(false);
    await expect(getComputedStyle(attention).color).not.toBe(getComputedStyle(unread).color);
  },
};

function Approval() {
  const [waiting, setWaiting] = useState(false);

  return (
    <div className="flex items-center gap-3 text-sm">
      <Speck
        state={waiting ? "attention" : "busy"}
        label={waiting ? "Waiting for your approval" : "Working"}
      />
      <Button variant="outline" size="sm" onClick={() => setWaiting((current) => !current)}>
        {waiting ? "Allow once" : "Ask for approval"}
      </Button>
    </div>
  );
}

export const AsksForApproval: Story = {
  render: () => <Approval />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Ask for approval" }));
    const waiting = canvas.getByRole("img", { name: "Waiting for your approval" });

    await waitFor(() => expect(turning(waiting)).toBe(false));
    await userEvent.click(canvas.getByRole("button", { name: "Allow once" }));
    await waitFor(() => expect(turning(canvas.getByRole("img", { name: "Working" }))).toBe(true));
  },
};

export const Decorative: Story = {
  render: () => (
    <span className="flex items-center gap-2 text-xs">
      <Speck state="busy" />
      Plan the menu
    </span>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("img")).toBeNull();
    await expect(canvas.queryByRole("status")).toBeNull();
  },
};
