import {
  AgentExchange,
  AgentExchangeContent,
  AgentExchangeMessage,
  AgentExchangeTrigger,
} from "@chef/ui/components/agent-exchange";
import { Button } from "@chef/ui/components/button";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { expect, userEvent, waitFor } from "storybook/test";

function Bot({ color, ink = "#fff" }: { color: string; ink?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <rect width="20" height="20" rx="10" fill={color} />
      <rect x="5.6" y="7.4" width="2.4" height="3.6" rx="1.2" fill={ink} />
      <rect x="12" y="7.4" width="2.4" height="3.6" rx="1.2" fill={ink} />
    </svg>
  );
}

type Agent = { name: string; avatar: ReactNode };

const lead: Agent = { name: "Lead", avatar: <Bot color="#6366f1" /> };
const reviewer: Agent = { name: "Reviewer", avatar: <Bot color="#f59e0b" ink="#3b2304" /> };

const longNamed: Agent = {
  name: "Principal-Release-Coordinator-For-The-Northern-Pantry-Renovation",
  avatar: <Bot color="#10b981" ink="#03291c" />,
};

type Sent = { from: Agent; to: Agent; time: string; text: string };

const shortExchange: Sent[] = [
  { from: lead, to: reviewer, time: "10:42", text: "Is the pantry hinge safe?" },
];

const longExchange: Sent[] = Array.from({ length: 12 }, (_, index) => {
  const forward = index % 2 === 0;

  return {
    from: forward ? lead : longNamed,
    to: forward ? longNamed : lead,
    time: `10:${String(40 + index).padStart(2, "0")}`,
    text: forward
      ? `Round ${index / 2 + 1}: can you check the shelf brackets against the plan before the carpenter arrives tomorrow morning, and say which ones need replacing?`
      : `Round ${(index + 1) / 2}: checked. Brackets 3 and 7 are loose; the rest hold. A long unbroken token for wrapping: pantry-shelf-bracket-inventory-revision-2026-final-final-v3.`,
  };
});

const names = (sent: ReadonlyArray<Sent>) => [
  ...new Map(
    sent.flatMap((item) => [item.from, item.to]).map((agent) => [agent.name, agent]),
  ).values(),
];

function summary(sent: ReadonlyArray<Sent>): string {
  const [only] = sent;

  if (sent.length === 1 && only) return `${only.from.name} messaged ${only.to.name}`;
  const people = names(sent).map((agent) => agent.name);

  return `${sent.length} messages between ${people.slice(0, -1).join(", ")} and ${people.at(-1)}`;
}

function Exchange({ sent, defaultOpen }: { sent: ReadonlyArray<Sent>; defaultOpen?: boolean }) {
  const label = summary(sent);

  return (
    <AgentExchange defaultOpen={defaultOpen}>
      <AgentExchangeTrigger
        avatars={names(sent).map((agent) => (
          <span key={agent.name}>{agent.avatar}</span>
        ))}
      >
        {label}
      </AgentExchangeTrigger>
      <AgentExchangeContent aria-label={label}>
        {sent.map((item) => (
          <AgentExchangeMessage
            key={`${item.time}-${item.from.name}`}
            avatar={item.from.avatar}
            sender={item.from.name}
            recipient={item.to.name}
            time={<time>{item.time}</time>}
          >
            <p>{item.text}</p>
          </AgentExchangeMessage>
        ))}
      </AgentExchangeContent>
    </AgentExchange>
  );
}

function LiveExchange() {
  const [sent, setSent] = useState<Sent[]>(shortExchange);

  return (
    <div className="space-y-4">
      <Exchange sent={sent} />
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          setSent((current) => [
            ...current,
            {
              from: current.at(-1)?.from === lead ? reviewer : lead,
              to: current.at(-1)?.from === lead ? lead : reviewer,
              time: `10:${43 + current.length}`,
              text: `Reply ${current.length + 1}`,
            },
          ])
        }
      >
        Deliver a message
      </Button>
    </div>
  );
}

const meta = {
  title: "Agents/Agent Exchange",
  component: AgentExchange,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Messages agents send each other, folded into one line in a chat: the avatars of the agents involved and a short summary. Clicking the line, or pressing Enter or Space on it, opens every message in place with its sender, recipient and time; focus stays on the line.",
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="mx-auto w-full max-w-2xl py-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AgentExchange>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
  render: () => <Exchange sent={shortExchange} />,
  play: async ({ canvas }) => {
    const line = canvas.getByRole("button", { name: "Lead messaged Reviewer" });

    await expect(line).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText("Is the pantry hinge safe?")).not.toBeInTheDocument();

    await userEvent.click(line);
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(canvas.getByText("Is the pantry hinge safe?")).toBeVisible());
    await expect(line).toHaveFocus();
  },
};

export const Expanded: Story = {
  render: () => <Exchange sent={shortExchange} defaultOpen />,
  play: async ({ canvas }) => {
    const list = canvas.getByRole("list", { name: "Lead messaged Reviewer" });

    await expect(list).toHaveTextContent("Lead");
    await expect(list).toHaveTextContent("to");
    await expect(list).toHaveTextContent("Reviewer");
    await expect(list).toHaveTextContent("10:42");
  },
};

export const LongExchange: Story = {
  render: () => <Exchange sent={longExchange} />,
  play: async ({ canvas }) => {
    const name = `12 messages between Lead and ${longNamed.name}`;
    const line = canvas.getByRole("button", { name });

    await expect(line).toHaveAttribute("aria-expanded", "false");

    line.focus();
    await userEvent.keyboard("{Enter}");
    await expect(line).toHaveAttribute("aria-expanded", "true");

    const messages = await canvas.findAllByRole("listitem");
    await expect(messages).toHaveLength(12);
    await expect(line).toHaveFocus();

    await userEvent.keyboard(" ");
    await expect(line).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(canvas.queryAllByRole("listitem")).toHaveLength(0));
  },
};

export const LongExchangeExpanded: Story = {
  render: () => <Exchange sent={longExchange} defaultOpen />,
};

export const Live: Story = {
  render: () => <LiveExchange />,
  play: async ({ canvas }) => {
    const deliver = canvas.getByRole("button", { name: "Deliver a message" });

    await userEvent.click(deliver);

    const line = canvas.getByRole("button", { name: "2 messages between Lead and Reviewer" });

    await expect(line).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(line);
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(deliver);

    await expect(
      canvas.getByRole("button", { name: "3 messages between Lead and Reviewer" }),
    ).toHaveAttribute("aria-expanded", "true");

    await waitFor(() => expect(canvas.getAllByRole("listitem")).toHaveLength(3));
  },
};
