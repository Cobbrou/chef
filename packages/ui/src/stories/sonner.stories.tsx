import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { toast } from "sonner";
import { Button } from "@chef/ui/components/button";
import { Toaster } from "@chef/ui/components/sonner";

function Notifications(args: ComponentProps<typeof Toaster>) {
  return (
    <div className="flex gap-3">
      <Button type="button" onClick={() => toast.success("Modifications enregistrées")}>Confirmer</Button>
      <Button type="button" variant="outline" onClick={() => toast.error("Enregistrement interrompu")}>Signaler une erreur</Button>
      <Toaster {...args} />
    </div>
  );
}

const meta = {
  title: "Primitives/Sonner",
  component: Toaster,
  render: (args, context) => <Notifications {...args} theme={context.globals.theme === "sombre" ? "dark" : "light"} />,
  args: { position: "bottom-right", closeButton: true },
  argTypes: { position: { control: "select", options: ["top-right", "top-center", "bottom-right", "bottom-center"] } },
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Feedback: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Confirmer" }));
    await waitFor(() => expect(within(document.body).getByText("Modifications enregistrées")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Signaler une erreur" }));
    await waitFor(() => expect(within(document.body).getByText("Enregistrement interrompu")).toBeVisible());
  },
};
