import { Badge } from "@chef/ui/components/badge";
import { Button } from "@chef/ui/components/button";
import { loaders } from "@chef/ui/components/dot-matrix-loader";
import { Spinner } from "@chef/ui/components/spinner";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Primitives/Spinner",
  component: Spinner,
} satisfies Meta<typeof Spinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Spinner className="size-3" />
      <Spinner />
      <Spinner className="size-6" />
      <Spinner className="size-8" />
    </div>
  ),
};

export const InButton: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Button disabled>
        <Spinner data-icon="inline-start" aria-label="Saving" />
        Saving…
      </Button>
      <Button variant="outline" disabled>
        <Spinner data-icon="inline-start" aria-label="Uploading" />
        Uploading
      </Button>
      <Badge variant="secondary">
        <Spinner data-icon="inline-start" aria-label="Syncing" />
        Syncing
      </Badge>
    </div>
  ),
};

export const LoadingRow: Story = {
  render: () => (
    <div className="flex w-80 items-center gap-3 rounded-lg border px-3 py-2.5 text-sm">
      <Spinner aria-label="Loading messages" />
      <span className="text-muted-foreground">Loading messages…</span>
    </div>
  ),
};

export const AllLoaders: Story = {
  render: () => (
    <ul className="grid grid-cols-4 gap-3">
      {loaders.map(({ name, title, Component }) => (
        <li
          key={name}
          className="flex flex-col items-center gap-2 rounded-lg border px-3 py-4 text-center"
        >
          <Component fit dotSize={4} cellPadding={2} aria-label={title} className="size-8" />
          <span className="text-sm">{title}</span>
          <span className="font-mono text-xs text-muted-foreground">{name}</span>
        </li>
      ))}
    </ul>
  ),
};
