import { IconArrowRotateClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateClockwise";
import { IconArrowRotateCounterClockwise } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconArrowRotateCounterClockwise";
import { IconBold } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconBold";
import { IconChevronBottom } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconChevronBottom";
import { IconItalic } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconItalic";
import { IconUnderline } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconUnderline";
import { Button } from "@chef/ui/components/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
} from "@chef/ui/components/button-group";
import { Input } from "@chef/ui/components/input";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Button Group",
  component: ButtonGroup,
  args: { orientation: "horizontal" },
  argTypes: {
    orientation: { control: "inline-radio", options: ["horizontal", "vertical"] },
  },
  render: (args) => (
    <ButtonGroup {...args} aria-label="Text formatting">
      <Button variant="outline" size="icon" aria-label="Bold">
        <IconBold />
      </Button>
      <Button variant="outline" size="icon" aria-label="Italic">
        <IconItalic />
      </Button>
      <Button variant="outline" size="icon" aria-label="Underline">
        <IconUnderline />
      </Button>
    </ButtonGroup>
  ),
} satisfies Meta<typeof ButtonGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Formatting: Story = {};

export const Vertical: Story = { args: { orientation: "vertical" } };

export const WithSeparator: Story = {
  render: (args) => (
    <ButtonGroup {...args} aria-label="Save options">
      <Button variant="secondary">Save</Button>
      <ButtonGroupSeparator />
      <Button variant="secondary" size="icon" aria-label="More save options">
        <IconChevronBottom />
      </Button>
    </ButtonGroup>
  ),
};

export const WithText: Story = {
  render: (args) => (
    <ButtonGroup {...args}>
      <ButtonGroupText render={<label htmlFor="button-group-website" />}>https://</ButtonGroupText>
      <Input id="button-group-website" placeholder="example.com" />
      <Button variant="outline">Visit</Button>
    </ButtonGroup>
  ),
};

export const Nested: Story = {
  render: (args) => (
    <ButtonGroup {...args} aria-label="Editor toolbar">
      <ButtonGroup aria-label="History">
        <Button variant="outline" size="icon" aria-label="Undo">
          <IconArrowRotateCounterClockwise />
        </Button>
        <Button variant="outline" size="icon" aria-label="Redo">
          <IconArrowRotateClockwise />
        </Button>
      </ButtonGroup>
      <ButtonGroup aria-label="Text formatting">
        <Button variant="outline" size="icon" aria-label="Bold">
          <IconBold />
        </Button>
        <Button variant="outline" size="icon" aria-label="Italic">
          <IconItalic />
        </Button>
      </ButtonGroup>
    </ButtonGroup>
  ),
};
