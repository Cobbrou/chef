import { IconFolders } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconFolders";
import { IconHistory } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconHistory";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@chef/ui/components/sidebar";
import { TooltipProvider } from "@chef/ui/components/tooltip";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

type Section = "Projects" | "Activity";

function NavigationContent() {
  const { state, setOpenMobile } = useSidebar();
  const [section, setSection] = useState<Section>("Projects");

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <span className="px-2 py-2 font-semibold">Workshop</span>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Explorer</SidebarGroupLabel>
            <SidebarGroupContent>
              <nav aria-label="Workshop navigation">
                <SidebarMenu>
                  {(["Projects", "Activity"] as const).map((name) => (
                    <SidebarMenuItem key={name}>
                      <SidebarMenuButton
                        type="button"
                        isActive={section === name}
                        tooltip={name}
                        onClick={() => {
                          setSection(name);
                          setOpenMobile(false);
                        }}
                      >
                        {name === "Projects" ? (
                          <IconFolders aria-hidden="true" />
                        ) : (
                          <IconHistory aria-hidden="true" />
                        )}
                        <span>{name}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <span className="px-2 py-2 text-xs text-muted-foreground">Local workspace</span>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-h-115">
        <header className="flex items-center gap-3 border-b p-4">
          <SidebarTrigger aria-label="Toggle sidebar" />
          <span role="status" className="text-sm text-muted-foreground">
            Sidebar {state === "expanded" ? "expanded" : "collapsed"}
          </span>
        </header>
        <div className="p-8">
          <h1 className="text-xl font-semibold">{section}</h1>
          <p className="mt-3 text-muted-foreground">
            {section === "Projects" ? "Your work folders." : "Your recent actions."}
          </p>
        </div>
      </SidebarInset>
    </>
  );
}

function Navigation() {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <NavigationContent />
      </SidebarProvider>
    </TooltipProvider>
  );
}

const meta = {
  title: "Primitives/Sidebar",
  component: Sidebar,
  render: () => <Navigation />,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LocalNavigation: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Projects" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Activity" }));
    await expect(canvas.getByRole("heading", { name: "Activity" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Toggle sidebar" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Sidebar collapsed");
  },
};
