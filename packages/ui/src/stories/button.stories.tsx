import { IconArrowRight } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRight";
import { IconPlusMedium } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconPlusMedium";
import { Button } from "@chef/ui/components/button";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Button",
  component: Button,
  args: { children: "Continue", variant: "default", size: "default", disabled: false },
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
      <Button>Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Delete</Button>
      <Button variant="link">Learn more</Button>
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">Extra small</Button>
      <Button size="sm">Small</Button>
      <Button>Default size</Button>
      <Button size="lg">Large</Button>
    </div>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Button>
        <IconPlusMedium data-icon="inline-start" />
        Add
      </Button>
      <Button variant="outline">
        Continue
        <IconArrowRight data-icon="inline-end" />
      </Button>
      <Button size="icon" aria-label="Add item">
        <IconPlusMedium />
      </Button>
    </div>
  ),
};

export const Disabled: Story = { args: { disabled: true, children: "Unavailable" } };
