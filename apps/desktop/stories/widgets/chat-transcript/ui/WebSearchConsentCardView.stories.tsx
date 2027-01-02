import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";

import exaLogo from "../../../../assets/connectors/exa.svg";
import keenableLogo from "../../../../assets/connectors/keenable.svg";
import {
  SearchConnectorView,
  WebSearchConsentCardView,
} from "../../../../src/renderer/widgets/chat-transcript/ui/WebSearchConsentCardView";

const turnOnKeenable = fn();

const meta = {
  title: "Chat transcript/Web search consent",
  component: WebSearchConsentCardView,
  decorators: [
    (Story) => (
      <div className="w-xl">
        <Story />
      </div>
    ),
  ],
  args: {
    approvalId: "web-search",
    onDecline: fn(),
    children: (
      <>
        <SearchConnectorView
          name="Exa"
          logo={exaLogo}
          notice="Searches go to Exa, a third party."
          privacyUrl="https://exa.ai/privacy-policy"
          onTurnOn={fn()}
        />
        <SearchConnectorView
          name="Keenable"
          logo={keenableLogo}
          notice="Searches go to Keenable, a third party."
          privacyUrl="https://keenable.ai/privacy"
          onTurnOn={turnOnKeenable}
        />
      </>
    ),
  },
} satisfies Meta<typeof WebSearchConsentCardView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const TwoConnectors: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Turn on Keenable" }));
    await expect(turnOnKeenable).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Not now" }));
    await expect(args.onDecline).toHaveBeenCalledOnce();
  },
};

export const TurningOn: Story = {
  args: {
    busy: true,
    children: (
      <SearchConnectorView
        name="Exa"
        logo={exaLogo}
        notice="Searches go to Exa, a third party."
        privacyUrl="https://exa.ai/privacy-policy"
        busy
        turningOn
        onTurnOn={fn()}
      />
    ),
  },
};

export const Declining: Story = { args: { busy: true, declining: true } };

export const Failed: Story = { args: { error: "Chef couldn’t save your answer. Try again." } };

export const Bare: Story = { args: { bare: true } };
