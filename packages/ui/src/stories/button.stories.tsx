import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { Button } from "@chef/ui/components/button";

const meta = {
  title: "Primitives/Button",
  component: Button,
  args: { children: "Continuer", variant: "default", size: "default", disabled: false },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "outline", "secondary", "ghost", "destructive", "link"],
    },
    size: {
      control: "select",
      options: ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"],
    },
    disabled: { control: "boolean" },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Variants: Story = {
  render: () => (
    <div className="flex max-w-xl flex-wrap items-center gap-3">
      <Button>Principal</Button>
      <Button variant="secondary">Secondaire</Button>
      <Button variant="outline">Contour</Button>
      <Button variant="ghost">Discret</Button>
      <Button variant="destructive">Supprimer</Button>
      <Button variant="link">En savoir plus</Button>
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">Très petit</Button>
      <Button size="sm">Petit</Button>
      <Button>Taille par défaut</Button>
      <Button size="lg">Grand</Button>
    </div>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Button><PlusIcon data-icon="inline-start" />Ajouter</Button>
      <Button variant="outline">Continuer<ArrowRightIcon data-icon="inline-end" /></Button>
      <Button size="icon" aria-label="Ajouter un élément"><PlusIcon /></Button>
    </div>
  ),
};

export const Disabled: Story = { args: { disabled: true, children: "Indisponible" } };
