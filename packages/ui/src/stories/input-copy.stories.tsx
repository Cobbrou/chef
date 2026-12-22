import { InputCopy } from "@chef/ui/components/input-copy";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent } from "storybook/test";

const meta = {
  title: "Primitives/Input Copy",
  component: InputCopy,
  args: {
    value: "https://chef.example/pair?code=7KQ2-M9XD",
    label: "Pairing link",
    variant: "button",
    align: "right",
    onCopy: fn(),
  },
  argTypes: {
    variant: { control: "inline-radio", options: ["icon", "button"] },
    align: { control: "inline-radio", options: ["left", "right"] },
    size: { control: "inline-radio", options: ["default", "compact"] },
  },
  render: (args) => <InputCopy {...args} className="w-80" />,
} satisfies Meta<typeof InputCopy>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Copy: Story = {
  play: async ({ canvas, args }) => {
    const write = spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Copy Pairing link" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByRole("button", { name: "Copied Pairing link" })).toHaveFocus();
    await expect(write).toHaveBeenCalledWith(args.value);
    await expect(args.onCopy).toHaveBeenCalledTimes(1);
  },
};

export const Failure: Story = {
  play: async ({ canvas, args }) => {
    spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    spyOn(document, "execCommand").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("button", { name: "Copy Pairing link" }));
    await expect(
      await canvas.findByRole("button", { name: "Copy failed Pairing link" }),
    ).toBeVisible();

    await expect(args.onCopy).not.toHaveBeenCalled();
  },
};

export const Icon: Story = { args: { variant: "icon", label: undefined } };
