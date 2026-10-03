import { Progress, ProgressLabel, ProgressValue } from "@chef/ui/components/progress";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

const meta = {
  title: "Primitives/Progress",
  component: Progress,
  args: { value: 40, max: 100, locale: "en-US" },
  argTypes: {
    value: { control: { type: "range", min: 0, max: 100, step: 1 } },
    max: { control: false },
    min: { control: false },
    locale: { control: false },
    format: { control: false },
    getAriaValueText: { control: false },
  },
  render: (args) => (
    <Progress {...args} className="w-80">
      <ProgressLabel>Uploading files</ProgressLabel>
      <ProgressValue />
    </Progress>
  ),
} satisfies Meta<typeof Progress>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Upload: Story = {
  play: async ({ canvas, args }) => {
    const progress = canvas.getByRole("progressbar", { name: "Uploading files" });
    await expect(progress).toHaveAttribute("aria-valuenow", String(args.value));
    await expect(progress).toHaveAttribute("aria-valuemax", "100");
    await expect(progress).toHaveTextContent(`${args.value}%`);
  },
};

export const Complete: Story = {
  args: { value: 100 },
  play: async ({ canvas }) => {
    const progress = canvas.getByRole("progressbar", { name: "Uploading files" });
    await expect(progress).toHaveAttribute("aria-valuenow", "100");
    await expect(progress).toHaveTextContent("100%");
  },
};

export const Indeterminate: Story = {
  args: { value: null },
  play: async ({ canvas }) => {
    const progress = canvas.getByRole("progressbar", { name: "Uploading files" });
    await expect(progress).not.toHaveAttribute("aria-valuenow");
    await expect(progress).not.toHaveTextContent("%");
  },
};
