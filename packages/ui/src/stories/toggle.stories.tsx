import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { BoldIcon } from "lucide-react";
import { Toggle } from "@chef/ui/components/toggle";

function TextFormatting(args: ComponentProps<typeof Toggle>) {
  const [pressed, setPressed] = useState(false);

  return (
    <div className="flex min-w-64 flex-col items-start gap-4">
      <Toggle {...args} aria-label="Gras" pressed={pressed} onPressedChange={setPressed}>
        <BoldIcon />
      </Toggle>
      <p className={pressed ? "font-bold" : "font-normal"}>Un aperçu de votre texte.</p>
      <p role="status" className="text-sm text-muted-foreground">
        {pressed ? "Gras activé" : "Gras désactivé"}
      </p>
    </div>
  );
}

const meta = {
  title: "Primitives/Toggle",
  component: Toggle,
  render: (args) => <TextFormatting {...args} />,
  args: { variant: "default", size: "default", disabled: false },
  argTypes: {
    variant: { control: "select", options: ["default", "outline"] },
    size: { control: "select", options: ["sm", "default", "lg"] },
    disabled: { control: "boolean" },
    pressed: { control: false },
    defaultPressed: { control: false },
    onPressedChange: { control: false },
  },
} satisfies Meta<typeof Toggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TextStyle: Story = {
  play: async ({ canvas }) => {
    const toggle = canvas.getByRole("button", { name: "Gras" });
    await expect(canvas.getByRole("status")).toHaveTextContent("Gras désactivé");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("status")).toHaveTextContent("Gras activé");
    await userEvent.keyboard(" ");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByRole("status")).toHaveTextContent("Gras désactivé");
  },
};

export const Outline: Story = { args: { variant: "outline" } };

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Toggle size="sm" aria-label="Gras, petit"><BoldIcon /></Toggle>
      <Toggle aria-label="Gras, taille par défaut"><BoldIcon /></Toggle>
      <Toggle size="lg" aria-label="Gras, grand"><BoldIcon /></Toggle>
    </div>
  ),
};

export const Pressed: Story = {
  render: (args) => <Toggle {...args} aria-label="Gras" defaultPressed><BoldIcon /></Toggle>,
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    const toggle = canvas.getByRole("button", { name: "Gras" });
    await expect(toggle).toBeDisabled();
    await userEvent.click(toggle, { pointerEventsCheck: 0 });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByRole("status")).toHaveTextContent("Gras désactivé");
  },
};
