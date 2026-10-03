import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@chef/ui/components/navigation-menu";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

const guides = [
  { href: "#introduction", title: "Introduction", description: "What the library offers." },
  { href: "#installation", title: "Installation", description: "Add it to a new project." },
  { href: "#theming", title: "Theming", description: "Adapt colors and typography." },
];

const components = [
  { href: "#accordion", title: "Accordion", description: "Stacked, expandable sections." },
  { href: "#tabs", title: "Tabs", description: "Switch between related panels." },
  { href: "#tooltip", title: "Tooltip", description: "Short hints on hover or focus." },
  { href: "#pagination", title: "Pagination", description: "Move through long lists." },
];

function LinkList({ items }: { items: typeof guides }) {
  return (
    <ul className="grid w-96 grid-cols-2 gap-1">
      {items.map((item) => (
        <li key={item.href}>
          <NavigationMenuLink href={item.href}>
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">{item.title}</span>
              <span className="text-muted-foreground">{item.description}</span>
            </span>
          </NavigationMenuLink>
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "Primitives/Navigation Menu",
  component: NavigationMenu,
  args: { align: "start" },
  argTypes: {
    align: { control: "inline-radio", options: ["start", "center", "end"] },
    value: { control: false },
    defaultValue: { control: false },
    onValueChange: { control: false },
  },
  render: (args) => (
    <div className="flex min-h-80 justify-center">
      <NavigationMenu {...args} aria-label="Documentation">
        <NavigationMenuList>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Getting started</NavigationMenuTrigger>
            <NavigationMenuContent>
              <LinkList items={guides} />
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Components</NavigationMenuTrigger>
            <NavigationMenuContent>
              <LinkList items={components} />
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuLink href="#changelog" className={navigationMenuTriggerStyle()}>
              Changelog
            </NavigationMenuLink>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>
    </div>
  ),
} satisfies Meta<typeof NavigationMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Documentation: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const gettingStarted = canvas.getByRole("button", { name: "Getting started" });
    const componentsTrigger = canvas.getByRole("button", { name: "Components" });

    await expect(gettingStarted).toHaveAttribute("aria-expanded", "false");
    await expect(page.queryByRole("link", { name: /Installation/ })).not.toBeInTheDocument();

    await userEvent.click(gettingStarted);
    await expect(gettingStarted).toHaveAttribute("aria-expanded", "true");
    const installation = await page.findByRole("link", { name: /Installation/ });
    await waitFor(() => expect(installation).toBeVisible());

    await userEvent.keyboard("{Escape}");
    await expect(gettingStarted).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(page.queryByRole("link", { name: /Installation/ })).not.toBeInTheDocument(),
    );

    await expect(gettingStarted).toHaveFocus();

    await userEvent.tab();
    await expect(componentsTrigger).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(componentsTrigger).toHaveAttribute("aria-expanded", "true");
    const tooltip = await page.findByRole("link", { name: /Tooltip/ });
    await waitFor(() => expect(tooltip).toBeVisible());
    await expect(page.queryByRole("link", { name: /Installation/ })).not.toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await expect(componentsTrigger).toHaveAttribute("aria-expanded", "false");
    await waitFor(() =>
      expect(page.queryByRole("link", { name: /Tooltip/ })).not.toBeInTheDocument(),
    );

    await expect(componentsTrigger).toHaveFocus();
  },
};
