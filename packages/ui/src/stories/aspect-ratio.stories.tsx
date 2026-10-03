import { AspectRatio } from "@chef/ui/components/aspect-ratio";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useId } from "react";

function Landscape() {
  const skyId = useId();

  return (
    <svg
      role="img"
      aria-label="Mountains at sunset"
      viewBox="0 0 160 90"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#f9a8d4" />
        </linearGradient>
      </defs>
      <rect width="160" height="90" fill={`url(#${skyId})`} />
      <circle cx="112" cy="40" r="12" fill="#fde68a" />
      <path d="M0 90 L40 48 L70 72 L104 36 L160 90 Z" fill="#312e81" opacity="0.85" />
      <path d="M0 90 L28 66 L60 82 L96 58 L132 78 L160 64 L160 90 Z" fill="#1e1b4b" />
    </svg>
  );
}

const meta = {
  title: "Primitives/Aspect Ratio",
  component: AspectRatio,
  args: { ratio: 16 / 9 },
  argTypes: {
    ratio: { control: { type: "number", min: 0.25, max: 4, step: 0.05 } },
  },
  render: (args) => (
    <div className="w-80">
      <AspectRatio {...args} className="overflow-hidden rounded-lg bg-muted">
        <Landscape />
      </AspectRatio>
    </div>
  ),
} satisfies Meta<typeof AspectRatio>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Widescreen: Story = {};

export const Square: Story = { args: { ratio: 1 } };

export const Portrait: Story = { args: { ratio: 3 / 4 } };
