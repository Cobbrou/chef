import { Card, CardContent } from "@chef/ui/components/card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@chef/ui/components/carousel";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState, type ComponentProps } from "react";
import { expect, userEvent, waitFor } from "storybook/test";

const tips = [
  { title: "Plan", body: "Write down the goal before you start." },
  { title: "Draft", body: "Sketch a first version quickly." },
  { title: "Review", body: "Read it again with fresh eyes." },
  { title: "Refine", body: "Keep what works, cut the rest." },
  { title: "Share", body: "Ask someone for feedback." },
] as const;

function Tips({ orientation = "horizontal" }: ComponentProps<typeof Carousel>) {
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);
  const vertical = orientation === "vertical";

  useEffect(() => {
    if (!api) return;
    const update = () => setCurrent(api.selectedScrollSnap());
    update();
    api.on("select", update).on("reInit", update);

    return () => {
      api.off("select", update).off("reInit", update);
    };
  }, [api]);

  return (
    <div
      className={
        vertical
          ? "flex flex-col items-center gap-16 py-12"
          : "flex flex-col items-center gap-4 px-12"
      }
    >
      <Carousel
        aria-label="Writing tips"
        orientation={orientation}
        setApi={setApi}
        className="w-64"
      >
        <CarouselContent className={vertical ? "h-48" : undefined}>
          {tips.map((tip, index) => (
            <CarouselItem key={tip.title} aria-label={`${index + 1} of ${tips.length}`}>
              <Card className={vertical ? "h-44" : "aspect-square"}>
                <CardContent className="flex h-full flex-col items-center justify-center text-center">
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-2xl font-semibold">{tip.title}</span>
                    <span className="text-sm text-muted-foreground">{tip.body}</span>
                  </div>
                </CardContent>
              </Card>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
      <p role="status" className="text-sm text-muted-foreground">
        Slide {current + 1} of {tips.length}: {tips[current]?.title}
      </p>
    </div>
  );
}

const meta = {
  title: "Primitives/Carousel",
  component: Carousel,
  args: { orientation: "horizontal" },
  argTypes: {
    orientation: { control: "inline-radio", options: ["horizontal", "vertical"] },
    opts: { control: false },
    plugins: { control: false },
    setApi: { control: false },
  },
  render: ({ orientation }) => <Tips orientation={orientation} />,
} satisfies Meta<typeof Carousel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WritingTips: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Writing tips" })).toBeVisible();
    const status = canvas.getByRole("status");
    const previous = canvas.getByRole("button", { name: "Previous slide" });
    const next = canvas.getByRole("button", { name: "Next slide" });
    await waitFor(() => expect(next).toBeEnabled());
    await expect(previous).toBeDisabled();
    await expect(status).toHaveTextContent("Slide 1 of 5: Plan");

    await userEvent.click(next);
    await waitFor(() => expect(status).toHaveTextContent("Slide 2 of 5: Draft"));
    await expect(previous).toBeEnabled();

    await expect(next).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(status).toHaveTextContent("Slide 3 of 5: Review"));
    await userEvent.keyboard("{ArrowLeft}");
    await waitFor(() => expect(status).toHaveTextContent("Slide 2 of 5: Draft"));

    await userEvent.click(previous);
    await waitFor(() => expect(status).toHaveTextContent("Slide 1 of 5: Plan"));
    await expect(previous).toBeDisabled();
  },
};

export const LastSlide: Story = {
  play: async ({ canvas }) => {
    const status = canvas.getByRole("status");
    const next = canvas.getByRole("button", { name: "Next slide" });
    await waitFor(() => expect(next).toBeEnabled());

    for (const slide of [2, 3, 4, 5]) {
      await userEvent.click(next);
      await waitFor(() => expect(status).toHaveTextContent(`Slide ${slide} of 5`));
    }

    await expect(status).toHaveTextContent("Share");
    await expect(next).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Previous slide" })).toBeEnabled();
  },
};

export const Vertical: Story = {
  args: { orientation: "vertical" },
  play: async ({ canvas }) => {
    const status = canvas.getByRole("status");
    const next = canvas.getByRole("button", { name: "Next slide" });
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await waitFor(() => expect(status).toHaveTextContent("Slide 2 of 5: Draft"));
    await expect(canvas.getByRole("button", { name: "Previous slide" })).toBeEnabled();
  },
};
