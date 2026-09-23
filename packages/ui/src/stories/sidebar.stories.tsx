import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { FolderKanbanIcon, HistoryIcon } from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "@chef/ui/components/sidebar";
import { TooltipProvider } from "@chef/ui/components/tooltip";

type Section = "Projets" | "Activité";

function NavigationContent() {
  const { state, setOpenMobile } = useSidebar();
  const [section, setSection] = useState<Section>("Projets");

  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-4 font-semibold">Atelier</SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Explorer</SidebarGroupLabel>
            <SidebarGroupContent>
              <nav aria-label="Navigation de l'atelier">
                <SidebarMenu>
                  {(["Projets", "Activité"] as const).map((name) => (
                    <SidebarMenuItem key={name}>
                      <SidebarMenuButton type="button" isActive={section === name} tooltip={name} onClick={() => { setSection(name); setOpenMobile(false); }}>
                        {name === "Projets" ? <FolderKanbanIcon aria-hidden="true" /> : <HistoryIcon aria-hidden="true" />}
                        <span>{name}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="p-4 text-xs text-muted-foreground">Espace local</SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-h-[460px]">
        <header className="flex items-center gap-3 border-b p-4">
          <SidebarTrigger aria-label="Afficher ou masquer la navigation" />
          <span role="status" className="text-sm text-muted-foreground">Navigation {state === "expanded" ? "développée" : "réduite"}</span>
        </header>
        <div className="p-8">
          <h1 className="text-xl font-semibold">{section}</h1>
          <p className="mt-3 text-muted-foreground">{section === "Projets" ? "Vos dossiers de travail." : "Vos dernières actions."}</p>
        </div>
      </SidebarInset>
    </>
  );
}

function Navigation() {
  return <TooltipProvider><SidebarProvider><NavigationContent /></SidebarProvider></TooltipProvider>;
}

const meta = {
  title: "Primitives/Sidebar",
  component: Sidebar,
  render: () => <Navigation />,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NavigationLocale: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Projets" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Activité" }));
    await expect(canvas.getByRole("heading", { name: "Activité" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Afficher ou masquer la navigation" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Navigation réduite");
  },
};
