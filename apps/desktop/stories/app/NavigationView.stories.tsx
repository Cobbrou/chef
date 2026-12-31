import { SidebarProvider } from "@chef/ui/components/sidebar";
import { IconPuzzle } from "@pixilui/icons/react/puzzle";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";

import {
  ChefHeaderView,
  MainNavigationView,
  MoreNavigationView,
  MorePageLinkView,
  NavigationView,
  PageLinkView,
} from "../../src/renderer/app/NavigationView";

const openSearch = fn();
const toggleMore = fn();

const meta = {
  title: "App/Navigation",
  component: NavigationView,
  subcomponents: {
    ChefHeaderView,
    MainNavigationView,
    MoreNavigationView,
    MorePageLinkView,
    PageLinkView,
  },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <SidebarProvider className="h-svh">
        <Story />
      </SidebarProvider>
    ),
  ],
  args: {
    header: <ChefHeaderView onNavigate={fn()} />,
    children: (
      <MainNavigationView
        disabled={false}
        current="contributions"
        inbox={3}
        updates={2}
        onNavigate={fn()}
        onSearch={openSearch}
        pages={
          <>
            <PageLinkView
              title="Time tracker"
              path="/plugins/time-tracker/today"
              icon={<IconPuzzle aria-hidden="true" className="size-4 shrink-0" />}
              active={false}
              onNavigate={fn()}
            />
            <MoreNavigationView open onOpenChange={toggleMore} onNavigate={fn()}>
              <MorePageLinkView
                title="Reports"
                path="/plugins/time-tracker/reports"
                icon={<IconPuzzle aria-hidden="true" className="size-4 shrink-0" />}
                active={false}
                onNavigate={fn()}
              />
            </MoreNavigationView>
          </>
        }
      />
    ),
  },
} satisfies Meta<typeof NavigationView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Pages: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Chef home" })).toHaveAttribute("href", "/");
    await expect(canvas.getByRole("link", { name: "Reports" })).toHaveAttribute(
      "href",
      "/plugins/time-tracker/reports",
    );

    await expect(canvas.getByRole("link", { name: "Inbox" })).toHaveAttribute("href", "/inbox");
    await expect(canvas.getByText("Waiting for you:").parentElement).toHaveTextContent(/3$/);
    await expect(canvas.getByText("Updates available:")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await expect(openSearch).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "More" }));
    await expect(toggleMore).toHaveBeenCalledOnce();
  },
};

export const Connecting: Story = {
  args: {
    children: (
      <MainNavigationView
        disabled
        inbox={0}
        updates={0}
        onNavigate={fn()}
        onSearch={fn()}
        pages={<MoreNavigationView open={false} onOpenChange={fn()} onNavigate={fn()} />}
      />
    ),
  },
};
