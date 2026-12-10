// Builds the Edit Bill modal's form data for one invoice: the
// same pickers as New Bill, plus the bill's current party,
// vendor and products even if they were deactivated since, stock
// with this bill's sold quantity added back, and the party
// balance excluding this bill (its "previous balance").

import "server-only";
import type { Invoice, InvoiceItem, Party, Product, Vendor } from "@/lib/types";
import type { BillEditInitial, BillFormData } from "./form";

export function buildEditBillData(args: {
  invoice: Invoice;
  items: InvoiceItem[];
  parties: Party[];
  products: Product[];
  vendors: Vendor[];
  stockMap: Map<string, number>;
  balances: Record<string, number>;
  nextInvoiceNo: string;
}): { data: BillFormData; edit: BillEditInitial } {
  const { invoice, items, parties, products, vendors, stockMap, balances } = args;
  const lines = items.filter((it) => it.invoice_id === invoice.id);

  const formParties = parties.filter(
    (p) => p.is_active || p.id === invoice.party_id,
  );
  const billProductIds = new Set(lines.map((l) => l.product_id));
  const formProducts = products.filter(
    (p) => p.is_active || billProductIds.has(p.id),
  );
  const formVendors = vendors.filter(
    (v) => v.is_active || v.id === invoice.vendor_id,
  );

  const stock: Record<string, number> = {};
  for (const p of formProducts) stock[p.id] = stockMap.get(p.id) ?? 0;
  for (const l of lines) stock[l.product_id] = (stock[l.product_id] ?? 0) + l.qty;

  const editBalances = { ...balances };
  editBalances[invoice.party_id] =
    (balances[invoice.party_id] ?? 0) - invoice.bill_total + invoice.paid_amount;

  return {
    data: {
      parties: formParties,
      products: formProducts,
      stock,
      balances: editBalances,
      nextInvoiceNo: args.nextInvoiceNo,
      vendors: formVendors.map((v) => ({
        id: v.id,
        name: v.name,
        company: v.company_name ?? null,
        phone: v.phone ?? null,
      })),
    },
    edit: {
      invoiceId: invoice.id,
      invoiceNo: invoice.invoice_no,
      date: invoice.date,
      partyId: invoice.party_id,
      vendorId: invoice.vendor_id ?? "",
      vendorRef: invoice.vendor_reference ?? "",
      paid: String(invoice.paid_amount / 100),
      items: lines.map((l) => ({
        productId: l.product_id,
        qty: String(l.qty),
        purchaseValue: String(l.purchase_rate_at_sale / 100),
        rate: String(l.rate / 100),
      })),
    },
  };
}
