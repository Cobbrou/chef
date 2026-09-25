import { Button } from "@chef/ui/components/button";
import { Toaster } from "@chef/ui/components/sonner";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { toast } from "sonner";
import { expect, userEvent, waitFor, within } from "storybook/test";

function Notifications(args: ComponentProps<typeof Toaster>) {
  return (
    <div className="flex gap-3">
      <Button type="button" onClick={() => toast.success("Changes saved")}>
        Confirm
      </Button>
      <Button type="button" variant="outline" onClick={() => toast.error("Save interrupted")}>
        Report an error
      </Button>
      <Toaster {...args} />
    </div>
  );
}

const meta = {
  title: "Primitives/Sonner",
  component: Toaster,
  render: (args, context) => (
    <Notifications {...args} theme={context.globals.theme === "dark" ? "dark" : "light"} />
  ),
  args: { position: "bottom-right", closeButton: true },
  argTypes: {
    position: {
      control: "select",
      options: ["top-right", "top-center", "bottom-right", "bottom-center"],
    },
  },
} satisfies Meta<typeof Toaster>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Feedback: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(within(document.body).getByText("Changes saved")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Report an error" }));
    await waitFor(() => expect(within(document.body).getByText("Save interrupted")).toBeVisible());
  },
};
