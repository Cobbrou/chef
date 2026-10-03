import { Checkbox } from "@chef/ui/components/checkbox";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@chef/ui/components/table";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

const invoices = [
  { id: "INV001", status: "Paid", method: "Credit card", amount: 250 },
  { id: "INV002", status: "Pending", method: "PayPal", amount: 150 },
  { id: "INV003", status: "Unpaid", method: "Bank transfer", amount: 350 },
  { id: "INV004", status: "Paid", method: "Credit card", amount: 450 },
  { id: "INV005", status: "Paid", method: "PayPal", amount: 550 },
] as const;

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function formatTotal(ids: readonly string[]) {
  return currency.format(
    invoices.filter((invoice) => ids.includes(invoice.id)).reduce((sum, i) => sum + i.amount, 0),
  );
}

const allIds = invoices.map((invoice) => invoice.id);

function Invoices() {
  return (
    <Table className="min-w-lg">
      <TableCaption>Recent invoices</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Invoice</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Method</TableHead>
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invoices.map((invoice) => (
          <TableRow key={invoice.id}>
            <TableCell>
              <span className="font-medium">{invoice.id}</span>
            </TableCell>
            <TableCell>{invoice.status}</TableCell>
            <TableCell>{invoice.method}</TableCell>
            <TableCell className="text-right">{currency.format(invoice.amount)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={3}>Total</TableCell>
          <TableCell className="text-right">{formatTotal(allIds)}</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function SelectableInvoices() {
  const [selected, setSelected] = useState<string[]>([]);
  const allSelected = selected.length === invoices.length;

  return (
    <div className="flex min-w-lg flex-col gap-3">
      <Table>
        <TableCaption>Select invoices to export</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">
              <Checkbox
                aria-label="Select all invoices"
                checked={allSelected}
                indeterminate={selected.length > 0 && !allSelected}
                onCheckedChange={(checked) => setSelected(checked ? allIds : [])}
              />
            </TableHead>
            <TableHead>Invoice</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((invoice) => {
            const isSelected = selected.includes(invoice.id);

            return (
              <TableRow key={invoice.id} data-state={isSelected ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${invoice.id}`}
                    checked={isSelected}
                    onCheckedChange={(checked) =>
                      setSelected((current) =>
                        checked
                          ? allIds.filter((id) => id === invoice.id || current.includes(id))
                          : current.filter((id) => id !== invoice.id),
                      )
                    }
                  />
                </TableCell>
                <TableCell>
                  <span className="font-medium">{invoice.id}</span>
                </TableCell>
                <TableCell>{invoice.status}</TableCell>
                <TableCell className="text-right">{currency.format(invoice.amount)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <p role="status" className="text-sm text-muted-foreground">
        {selected.length} of {invoices.length} selected, {formatTotal(selected)}
      </p>
    </div>
  );
}

const meta = {
  title: "Primitives/Table",
  component: Table,
  render: () => <Invoices />,
} satisfies Meta<typeof Table>;

export default meta;

type Story = StoryObj<typeof meta>;

export const InvoiceList: Story = {};

export const RowSelection: Story = {
  render: () => <SelectableInvoices />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Select invoices to export" })).toBeVisible();
    const status = canvas.getByRole("status");
    const selectAll = canvas.getByRole("checkbox", { name: "Select all invoices" });
    await expect(status).toHaveTextContent("0 of 5 selected, $0.00");

    await userEvent.click(canvas.getByRole("checkbox", { name: "Select INV003" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select INV005" }));
    await expect(canvas.getByRole("checkbox", { name: "Select INV003" })).toBeChecked();
    await expect(selectAll).toHaveAttribute("aria-checked", "mixed");
    await expect(status).toHaveTextContent("2 of 5 selected, $900.00");

    await userEvent.click(selectAll);
    await expect(selectAll).toBeChecked();
    await expect(status).toHaveTextContent("5 of 5 selected, $1,750.00");

    await userEvent.keyboard(" ");
    await expect(selectAll).not.toBeChecked();
    await expect(canvas.getByRole("checkbox", { name: "Select INV003" })).not.toBeChecked();
    await expect(status).toHaveTextContent("0 of 5 selected, $0.00");
  },
};
