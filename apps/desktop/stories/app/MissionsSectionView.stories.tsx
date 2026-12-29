import { SidebarProvider } from "@chef/ui/components/sidebar";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import {
  MissionSectionEntryView,
  MissionsSectionView,
  StartedMissionsView,
} from "../../src/renderer/app/MissionsSectionView";

const toggle = fn();

const meta = {
  title: "App/Missions section",
  component: MissionsSectionView,
  subcomponents: { MissionSectionEntryView, StartedMissionsView },
  decorators: [
    (Story) => (
      <SidebarProvider className="min-h-0 w-64">
        <div className="w-full bg-sidebar text-sidebar-foreground">
          <Story />
        </div>
      </SidebarProvider>
    ),
  ],
  args: {
    sort: "mission-status",
    disabled: false,
    empty: false,
    children: (
      <>
        <MissionSectionEntryView label="In progress" missions={2} open onOpenChange={toggle}>
          <li className="px-2 text-xs">Fix the sidebar scroll</li>
          <StartedMissionsView name="Fix the sidebar scroll">
            <li className="px-2 text-xs">Check the scroll on Windows</li>
          </StartedMissionsView>
        </MissionSectionEntryView>
        <MissionSectionEntryView label="Completed" missions={4} open={false} onOpenChange={fn()}>
          <li className="px-2 text-xs">Move billing to its own page</li>
        </MissionSectionEntryView>
      </>
    ),
    onSortChange: fn(),
    onNavigate: fn(),
    onAddProject: fn(),
    renderProjectDrawer: (trigger) => trigger,
  },
} satisfies Meta<typeof MissionsSectionView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Sections: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("list", { name: "Missions by mission status" })).toBeVisible();
    await expect(
      canvas.getByRole("list", { name: "Missions started by Fix the sidebar scroll" }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "In progress" }));
    await expect(toggle).toHaveBeenCalledOnce();

    await userEvent.click(canvas.getByRole("button", { name: "More actions for Missions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Add a project" }));
    await expect(args.onAddProject).toHaveBeenCalledOnce();
  },
};

export const Empty: Story = { args: { sort: "project", empty: true, children: null } };

export const Connecting: Story = {
  args: { sort: "project", disabled: true, children: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Add project" })).toBeDisabled();
  },
};
