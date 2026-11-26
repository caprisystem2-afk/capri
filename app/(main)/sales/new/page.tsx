// New Bill page (Brief section 3, module 03). Loads the data the form
// needs: active parties with their current balances, active products
// with available stock, and the next invoice number.

import Link from "next/link";
import { getInvoices, getParties, getProducts, getSettings } from "@/lib/db";
import { availableStockMap, nextInvoiceNo, partyBalance } from "@/lib/calc";
import { NewBillForm, type BillFormData } from "./form";

export const dynamic = "force-dynamic";

export default async function NewBillPage() {
  const [parties, products, invoices, settings, stockMap] = await Promise.all([
    getParties(),
    getProducts(),
    getInvoices(),
    getSettings(),
    availableStockMap(),
  ]);

  const activeParties = parties.filter((p) => p.is_active);
  const activeProducts = products.filter((p) => p.is_active);

  const balances: Record<string, number> = {};
  for (const p of activeParties) {
    balances[p.id] = await partyBalance(p.id);
  }
  const stock: Record<string, number> = {};
  for (const p of activeProducts) {
    stock[p.id] = stockMap.get(p.id) ?? 0;
  }

  const data: BillFormData = {
    parties: activeParties,
    products: activeProducts,
    stock,
    balances,
    nextInvoiceNo: nextInvoiceNo(settings.invoice_prefix, invoices, settings.last_invoice_no ?? 0),
  };

  return (
    <div>
      <p className="text-sm">
        <Link href="/sales" className="text-[#166534] underline">
          ← Back to Sales &amp; Billing
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-black">Sales &amp; Billing</h1>
      {activeProducts.length === 0 ? (
        <p className="mt-4 rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
          No active products with stock yet. Add a product and Stock In first, then create a bill.
        </p>
      ) : (
        <NewBillForm data={data} />
      )}
    </div>
  );
}
