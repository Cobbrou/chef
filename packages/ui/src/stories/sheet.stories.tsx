import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@chef/ui/components/button";
import { Input } from "@chef/ui/components/input";
import {
  Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger,
} from "@chef/ui/components/sheet";

function Editor({ instant = false, closeLabel = "Fermer" }: { instant?: boolean; closeLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("Atelier");
  const [draft, setDraft] = useState(name);

  return (
    <div className="space-y-4 p-8">
      <p role="status">Nom enregistré : {name}</p>
      <Sheet open={open} onOpenChange={(next) => { setOpen(next); if (next) setDraft(name); }}>
        <SheetTrigger render={<Button variant="outline" />}>Modifier le nom</SheetTrigger>
        <SheetContent instant={instant} closeLabel={closeLabel}>
          <SheetHeader>
            <SheetTitle>Modifier le nom</SheetTitle>
            <SheetDescription>Donnez un nom à votre espace de travail.</SheetDescription>
          </SheetHeader>
          <form className="flex flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); setName(draft); setOpen(false); }}>
            <div className="space-y-2 px-4">
              <label htmlFor="sheet-name">Nom</label>
              <Input id="sheet-name" value={draft} onChange={(event) => setDraft(event.target.value)} />
            </div>
            <SheetFooter><Button type="submit">Enregistrer</Button></SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const meta = {
  title: "Primitives/Sheet",
  component: SheetContent,
  args: { instant: false, closeLabel: "Fermer" },
  render: ({ instant, closeLabel }) => <Editor instant={instant} closeLabel={closeLabel} />,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SheetContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Edition: Story = {
  args: { instant: true },
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("button", { name: "Modifier le nom" });
    await userEvent.click(trigger);
    const dialog = await page.findByRole("dialog", { name: "Modifier le nom" });
    const drawer = within(dialog);
    const input = drawer.getByLabelText("Nom");
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, "Brouillon");
    drawer.getByRole("button", { name: "Fermer" }).focus();
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(page.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(canvas.getByRole("status")).toHaveTextContent("Nom enregistré : Atelier");
    await userEvent.keyboard("{Enter}");
    const reopened = within(await page.findByRole("dialog", { name: "Modifier le nom" }));
    await expect(reopened.getByLabelText("Nom")).toHaveValue("Atelier");
    await userEvent.clear(reopened.getByLabelText("Nom"));
    await userEvent.type(reopened.getByLabelText("Nom"), "Laboratoire");
    await userEvent.click(reopened.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(page.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(canvas.getByRole("status")).toHaveTextContent("Nom enregistré : Laboratoire");
  },
};
