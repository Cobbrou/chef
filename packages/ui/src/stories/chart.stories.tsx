import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@chef/ui/components/chart";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps, ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
} from "recharts";
import { expect, userEvent } from "storybook/test";

const visitors = [
  { month: "January", desktop: 186, mobile: 80 },
  { month: "February", desktop: 305, mobile: 200 },
  { month: "March", desktop: 237, mobile: 120 },
  { month: "April", desktop: 73, mobile: 190 },
  { month: "May", desktop: 209, mobile: 130 },
  { month: "June", desktop: 214, mobile: 140 },
];

const visitorsConfig = {
  desktop: { label: "Desktop", color: "var(--chart-1)" },
  mobile: { label: "Mobile", color: "var(--chart-2)" },
} satisfies ChartConfig;

const browsers = [
  { browser: "chrome", visitors: 275, fill: "var(--color-chrome)" },
  { browser: "safari", visitors: 200, fill: "var(--color-safari)" },
  { browser: "firefox", visitors: 187, fill: "var(--color-firefox)" },
  { browser: "edge", visitors: 173, fill: "var(--color-edge)" },
  { browser: "other", visitors: 90, fill: "var(--color-other)" },
];

const browsersConfig = {
  visitors: { label: "Visitors" },
  chrome: { label: "Chrome", color: "var(--chart-1)" },
  safari: { label: "Safari", color: "var(--chart-2)" },
  firefox: { label: "Firefox", color: "var(--chart-3)" },
  edge: { label: "Edge", color: "var(--chart-4)" },
  other: { label: "Other", color: "var(--chart-5)" },
} satisfies ChartConfig;

type TooltipArgs = Pick<ComponentProps<typeof ChartTooltipContent>, "indicator" | "hideLabel">;

function ChartFigure({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </figcaption>
      {children}
    </figure>
  );
}

const meta = {
  title: "Primitives/Chart",
  component: ChartTooltipContent,
  args: { indicator: "dot", hideLabel: false },
  argTypes: {
    indicator: { control: "inline-radio", options: ["dot", "line", "dashed"] },
    hideLabel: { control: "boolean" },
  },
  render: ({ indicator, hideLabel }: TooltipArgs) => (
    <ChartFigure
      title="Monthly visitors"
      description="Desktop and mobile visitors, January to June."
    >
      <ChartContainer config={visitorsConfig} className="h-64 w-lg">
        <BarChart
          accessibilityLayer
          data={visitors}
          title="Monthly visitors"
          desc="Desktop and mobile visitors, January to June."
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={10}
            tickFormatter={(value: string) => value.slice(0, 3)}
          />
          <ChartTooltip
            content={<ChartTooltipContent indicator={indicator} hideLabel={hideLabel} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="desktop" fill="var(--color-desktop)" radius={4} />
          <Bar dataKey="mobile" fill="var(--color-mobile)" radius={4} />
        </BarChart>
      </ChartContainer>
    </ChartFigure>
  ),
} satisfies Meta<typeof ChartTooltipContent>;

export default meta;

type Story = StoryObj<typeof meta>;

export const BarVisitors: Story = {
  play: async ({ canvas }) => {
    const chart = canvas.getByRole("application", { name: "Monthly visitors" });
    await expect(canvas.getByText("Desktop")).toBeVisible();
    await expect(canvas.getByText("Mobile")).toBeVisible();
    await expect(canvas.queryByText("February")).not.toBeInTheDocument();

    await userEvent.tab();
    await expect(chart).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(await canvas.findByText("February")).toBeVisible();
    await expect(canvas.getByText("305")).toBeVisible();
    await expect(canvas.getByText("200")).toBeVisible();
  },
};

export const LineVisitors: Story = {
  args: { indicator: "line" },
  render: ({ indicator, hideLabel }: TooltipArgs) => (
    <ChartFigure title="Visitor trend" description="Desktop and mobile visitors, January to June.">
      <ChartContainer config={visitorsConfig} className="h-64 w-lg">
        <LineChart
          accessibilityLayer
          data={visitors}
          margin={{ left: 12, right: 12 }}
          title="Visitor trend"
          desc="Desktop and mobile visitors, January to June."
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value: string) => value.slice(0, 3)}
          />
          <ChartTooltip
            content={<ChartTooltipContent indicator={indicator} hideLabel={hideLabel} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Line
            dataKey="desktop"
            type="monotone"
            stroke="var(--color-desktop)"
            strokeWidth={2}
            dot={false}
          />
          <Line
            dataKey="mobile"
            type="monotone"
            stroke="var(--color-mobile)"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ChartContainer>
    </ChartFigure>
  ),
};

export const StackedArea: Story = {
  args: { indicator: "dashed" },
  render: ({ indicator, hideLabel }: TooltipArgs) => (
    <ChartFigure
      title="Total visitors"
      description="Stacked desktop and mobile visitors, January to June."
    >
      <ChartContainer config={visitorsConfig} className="h-64 w-lg">
        <AreaChart
          accessibilityLayer
          data={visitors}
          margin={{ left: 12, right: 12 }}
          title="Total visitors"
          desc="Stacked desktop and mobile visitors, January to June."
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value: string) => value.slice(0, 3)}
          />
          <ChartTooltip
            content={<ChartTooltipContent indicator={indicator} hideLabel={hideLabel} />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          <Area
            dataKey="mobile"
            type="natural"
            stackId="visitors"
            fill="var(--color-mobile)"
            fillOpacity={0.4}
            stroke="var(--color-mobile)"
          />
          <Area
            dataKey="desktop"
            type="natural"
            stackId="visitors"
            fill="var(--color-desktop)"
            fillOpacity={0.4}
            stroke="var(--color-desktop)"
          />
        </AreaChart>
      </ChartContainer>
    </ChartFigure>
  ),
};

export const BrowserShare: Story = {
  args: { hideLabel: true },
  render: ({ indicator, hideLabel }: TooltipArgs) => (
    <ChartFigure
      title="Visitors by browser"
      description="Share of visitors per browser, January to June."
    >
      <ChartContainer config={browsersConfig} className="h-72 w-sm">
        <PieChart
          title="Visitors by browser"
          desc="Share of visitors per browser, January to June."
        >
          <ChartTooltip
            content={
              <ChartTooltipContent indicator={indicator} hideLabel={hideLabel} nameKey="browser" />
            }
          />
          <ChartLegend content={<ChartLegendContent nameKey="browser" />} />
          <Pie data={browsers} dataKey="visitors" nameKey="browser" innerRadius={50} />
        </PieChart>
      </ChartContainer>
    </ChartFigure>
  ),
};

const ramp = [
  "bg-chart-ramp-0",
  "bg-chart-ramp-1",
  "bg-chart-ramp-2",
  "bg-chart-ramp-3",
  "bg-chart-ramp-4",
];

function RampSwatches({ label }: { label: string }) {
  return (
    <div role="img" aria-label={label} className="flex gap-1 bg-background p-4">
      {ramp.map((swatch) => (
        <span key={swatch} className={`size-6 rounded-sm ${swatch}`} />
      ))}
    </div>
  );
}

function paintedPixel(colors: string[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d")!;

  for (const color of colors) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
  }

  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;

  return { red, green, blue, luminance: 0.2126 * red + 0.7152 * green + 0.0722 * blue };
}

export const Ramp: Story = {
  render: () => (
    <div className="flex flex-col">
      <RampSwatches label="Light ramp" />
      <div className="dark">
        <RampSwatches label="Dark ramp" />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    for (const label of ["Light ramp", "Dark ramp"]) {
      const strip = canvas.getByRole("img", { name: label });
      const background = getComputedStyle(strip).backgroundColor;
      const page = paintedPixel([background]);
      const levels = Array.from(strip.children, (swatch) =>
        paintedPixel([background, getComputedStyle(swatch).backgroundColor]),
      );

      const contrast = levels.map((level) => Math.abs(level.luminance - page.luminance));

      await expect(contrast).toEqual([...contrast].sort((left, right) => left - right));
      await expect(new Set(contrast).size).toBe(ramp.length);

      for (const { red, green, blue } of levels.slice(1))
        await expect(blue > green && green > red).toBe(true);
    }
  },
};
