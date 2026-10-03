import { Card, CardContent, CardFooter, CardHeader } from "@chef/ui/components/card";
import { Skeleton } from "@chef/ui/components/skeleton";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Skeleton",
  component: Skeleton,
  render: (args) => (
    <div aria-busy="true" className="flex w-80 items-center gap-3">
      <span className="sr-only">Loading profile</span>
      <div className="size-10 shrink-0 overflow-hidden rounded-full">
        <Skeleton {...args} className="size-full" />
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton {...args} className="h-4 w-3/4" />
        <Skeleton {...args} className="h-4 w-1/2" />
      </div>
    </div>
  ),
} satisfies Meta<typeof Skeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Profile: Story = {};

export const LoadingCard: Story = {
  render: () => (
    <Card aria-busy="true" className="w-80">
      <span className="sr-only">Loading report</span>
      <CardHeader>
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-full" />
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-2">
          <Skeleton className="aspect-video w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-24" />
        </div>
      </CardFooter>
    </Card>
  ),
};

export const List: Story = {
  render: () => (
    <ul aria-busy="true" aria-label="Loading messages" className="flex w-80 flex-col gap-4">
      {["first", "second", "third"].map((key) => (
        <li key={key} className="flex items-center gap-3">
          <div className="size-8 shrink-0 overflow-hidden rounded-full">
            <Skeleton className="size-full" />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        </li>
      ))}
    </ul>
  ),
};
