import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@chef/ui/components/accordion";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, userEvent, waitFor } from "storybook/test";

function Faq(args: ComponentProps<typeof Accordion>) {
  return (
    <Accordion {...args} className="w-96">
      <AccordionItem value="shipping">
        <AccordionTrigger>How long does shipping take?</AccordionTrigger>
        <AccordionContent>
          <p>Orders arrive within three to five business days.</p>
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="returns">
        <AccordionTrigger>Can I return an item?</AccordionTrigger>
        <AccordionContent>
          <p>Returns are accepted for 30 days after delivery.</p>
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="gift" disabled>
        <AccordionTrigger>Do you offer gift wrapping?</AccordionTrigger>
        <AccordionContent>
          <p>Gift wrapping is coming soon.</p>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

const meta = {
  title: "Primitives/Accordion",
  component: Accordion,
  render: (args) => <Faq {...args} />,
  args: { multiple: false, disabled: false },
  argTypes: {
    multiple: { control: "boolean" },
    disabled: { control: "boolean" },
    value: { control: false },
    defaultValue: { control: false },
    onValueChange: { control: false },
  },
} satisfies Meta<typeof Accordion>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Questions: Story = {
  play: async ({ canvas }) => {
    const shipping = canvas.getByRole("button", { name: "How long does shipping take?" });
    const returns = canvas.getByRole("button", { name: "Can I return an item?" });
    const gift = canvas.getByRole("button", { name: "Do you offer gift wrapping?" });

    await expect(shipping).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText(/three to five business days/)).not.toBeInTheDocument();

    await userEvent.click(shipping);
    await expect(shipping).toHaveAttribute("aria-expanded", "true");
    await expect(
      await canvas.findByRole("region", { name: "How long does shipping take?" }),
    ).toHaveTextContent("three to five business days");

    await userEvent.tab();
    await expect(returns).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(returns).toHaveAttribute("aria-expanded", "true");
    await expect(
      await canvas.findByRole("region", { name: "Can I return an item?" }),
    ).toHaveTextContent("30 days after delivery");

    await expect(shipping).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(
        canvas.queryByRole("region", { name: "How long does shipping take?" }),
      ).not.toBeInTheDocument(),
    );

    await userEvent.keyboard(" ");
    await expect(returns).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(
        canvas.queryByRole("region", { name: "Can I return an item?" }),
      ).not.toBeInTheDocument(),
    );

    await userEvent.click(gift, { pointerEventsCheck: 0 });
    await expect(gift).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText(/Gift wrapping is coming soon/)).not.toBeInTheDocument();
  },
};

export const Multiple: Story = {
  args: { multiple: true, defaultValue: ["shipping"] },
  play: async ({ canvas }) => {
    const shipping = canvas.getByRole("button", { name: "How long does shipping take?" });
    const returns = canvas.getByRole("button", { name: "Can I return an item?" });
    await expect(shipping).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(returns);
    await expect(returns).toHaveAttribute("aria-expanded", "true");
    await expect(shipping).toHaveAttribute("aria-expanded", "true");
    await expect(
      canvas.getByRole("region", { name: "How long does shipping take?" }),
    ).toBeVisible();

    await expect(canvas.getByRole("region", { name: "Can I return an item?" })).toBeVisible();
  },
};

export const Disabled: Story = { args: { disabled: true } };
