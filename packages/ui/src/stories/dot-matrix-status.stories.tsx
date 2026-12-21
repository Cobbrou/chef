import { DotMatrixStatus, type DotMatrixStatusState } from "@chef/ui/components/dot-matrix-status";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

const meta = {
  title: "Primitives/Dot Matrix Status",
  component: DotMatrixStatus,
  args: { state: "idle", label: "Idle" },
  argTypes: {
    state: { control: "select", options: ["idle", "busy", "unread", "attention"] },
  },
} satisfies Meta<typeof DotMatrixStatus>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const states: ReadonlyArray<{ state: DotMatrixStatusState; label: string }> = [
  { state: "idle", label: "Idle" },
  { state: "busy", label: "Working" },
  { state: "unread", label: "Finished since you last looked" },
  { state: "attention", label: "Waiting for your approval" },
];

const litDots = (element: Element) =>
  [...element.querySelectorAll(".dmx-dot")].filter(
    (dot) => getComputedStyle(dot).visibility !== "hidden",
  );

const brightest = (element: Element) =>
  Math.max(...litDots(element).map((dot) => Number(getComputedStyle(dot).opacity)));

export const States: Story = {
  render: () => (
    <ul className="flex flex-col gap-2 text-xs">
      {states.map(({ state, label }) => (
        <li key={state} className="flex items-center gap-2">
          <DotMatrixStatus state={state} label={label} />
          {label}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvas }) => {
    const idle = canvas.getByRole("img", { name: "Idle" });
    const unread = canvas.getByRole("img", { name: "Finished since you last looked" });
    const attention = canvas.getByRole("img", { name: "Waiting for your approval" });

    await expect(canvas.getByRole("img", { name: "Working" })).toBeVisible();
    await expect(brightest(unread)).toBeGreaterThan(brightest(idle));
    await expect(litDots(unread)).toHaveLength(9);
    await expect(litDots(attention)).toHaveLength(8);
    await expect(getComputedStyle(attention).color).not.toBe(getComputedStyle(unread).color);
  },
};

export const Decorative: Story = {
  render: () => (
    <span className="flex items-center gap-2 text-xs">
      <DotMatrixStatus state="busy" />
      Plan the menu
    </span>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole("img")).toBeNull();
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(
      canvasElement.querySelector('[data-slot="dot-matrix-status"][aria-hidden="true"]'),
    ).not.toBeNull();
  },
};
