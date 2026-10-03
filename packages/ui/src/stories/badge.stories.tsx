import { IconCircleCheck } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleCheck";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { Badge } from "@chef/ui/components/badge";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Badge",
  component: Badge,
  args: { children: "New", variant: "default" },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "secondary", "destructive", "outline", "ghost", "link"],
    },
    children: { control: "text" },
    render: { control: false },
  },
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge>Default</Badge>
      <Badge variant="secondary">Secondary</Badge>
      <Badge variant="destructive">Destructive</Badge>
      <Badge variant="outline">Outline</Badge>
      <Badge variant="ghost">Ghost</Badge>
      <Badge variant="link">Link</Badge>
    </div>
  ),
};

export const WithIcons: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">
        <IconCircleCheck data-icon="inline-start" />
        Verified
      </Badge>
      <Badge variant="destructive">
        <IconExclamationTriangle data-icon="inline-start" />
        Expired
      </Badge>
      <Badge variant="outline">12 unread</Badge>
    </div>
  ),
};
