import { IconCircleInfo } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconCircleInfo";
import { IconExclamationTriangle } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconExclamationTriangle";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@chef/ui/components/alert";
import { Button } from "@chef/ui/components/button";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Alert",
  component: Alert,
  args: { variant: "default" },
  argTypes: {
    variant: { control: "select", options: ["default", "destructive"] },
  },
  render: (args) => (
    <Alert {...args} className="w-96">
      {args.variant === "destructive" ? <IconExclamationTriangle /> : <IconCircleInfo />}
      <AlertTitle>{args.variant === "destructive" ? "Sync failed" : "Update available"}</AlertTitle>
      <AlertDescription>
        {args.variant === "destructive"
          ? "Your latest changes could not be saved. Check your connection and try again."
          : "A new version is ready. Restart the app to apply it."}
      </AlertDescription>
    </Alert>
  ),
} satisfies Meta<typeof Alert>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Destructive: Story = { args: { variant: "destructive" } };

export const WithAction: Story = {
  render: (args) => (
    <Alert {...args} className="w-96">
      <IconCircleInfo />
      <AlertTitle>Draft restored</AlertTitle>
      <AlertDescription>We recovered the text you were writing before closing.</AlertDescription>
      <AlertAction>
        <Button size="xs" variant="outline">
          Discard
        </Button>
      </AlertAction>
    </Alert>
  ),
};

export const TitleOnly: Story = {
  render: (args) => (
    <Alert {...args} className="w-96">
      <IconCircleInfo />
      <AlertTitle>Your preferences have been saved.</AlertTitle>
    </Alert>
  ),
};
