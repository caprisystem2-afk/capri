// Calculations — Brief section 4 (Calculation Reference).
// All money in paisa (integer), all quantities in product units.

import { readTable } from "./store";
import type { Product } from "./types";

/** Available stock = opening stock + sum(qty_in) − sum(qty_out). */
export async function availableStock(productId: string): Promise<number> {
  const movements = await readTable("stock_movements");
  let qty = 0;
  for (const m of movements) {
    if (m.product_id !== productId) continue;
    qty += m.qty_in - m.qty_out;
  }
  return qty;
}

/** Available stock for every product, as a map productId -> qty. */
export async function availableStockMap(): Promise<Map<string, number>> {
  const movements = await readTable("stock_movements");
  const map = new Map<string, number>();
  for (const m of movements) {
    map.set(m.product_id, (map.get(m.product_id) ?? 0) + m.qty_in - m.qty_out);
  }
  return map;
}

/** Stock value = available quantity × purchase rate (paisa). */
export function stockValue(product: Product, availableQty: number): number {
  return availableQty * product.purchase_rate;
}

/** Party remaining balance = opening balance + total bills − total payments. */
export async function partyBalance(partyId: string): Promise<number> {
  const [parties, invoices, payments] = await Promise.all([
    readTable("parties"),
    readTable("invoices"),
    readTable("payments"),
  ]);
  const party = parties.find((p) => p.id === partyId);
  if (!party) return 0;
  let balance = party.opening_balance;
  for (const inv of invoices) {
    if (inv.party_id === partyId) balance += inv.bill_total;
  }
  for (const pay of payments) {
    if (pay.party_id === partyId) balance -= pay.amount;
  }
  return balance;
}

/** Sum of remaining balances of all parties (dashboard "Pending Payments"). */
export async function totalPendingPayments(): Promise<number> {
  const parties = await readTable("parties");
  let total = 0;
  for (const p of parties) {
    total += await partyBalance(p.id);
  }
  return total;
}

/**
 * Today's business summary (Brief section 4.1 / Dashboard spec).
 * Profit is on sales value, not cash received:
 *   estimated profit = sales − COGS, COGS = sold qty × purchase_rate_at_sale.
 */
export async function todaySummary(dateISO: string): Promise<{
  sales: number;
  paymentsReceived: number;
  expenses: number;
  cogs: number;
  profit: number;
}> {
  const [invoices, items, payments, expenses] = await Promise.all([
    readTable("invoices"),
    readTable("invoice_items"),
    readTable("payments"),
    readTable("expenses"),
  ]);
  const todayInvoices = invoices.filter((i) => i.date === dateISO);
  const todayIds = new Set(todayInvoices.map((i) => i.id));
  const sales = todayInvoices.reduce((sum, i) => sum + i.bill_total, 0);
  const paymentsReceived = payments
    .filter((p) => p.date === dateISO)
    .reduce((sum, p) => sum + p.amount, 0);
  const expensesTotal = expenses
    .filter((e) => e.date === dateISO)
    .reduce((sum, e) => sum + e.amount, 0);
  const cogs = items
    .filter((it) => todayIds.has(it.invoice_id))
    .reduce((sum, it) => sum + it.qty * it.purchase_rate_at_sale, 0);
  return {
    sales,
    paymentsReceived,
    expenses: expensesTotal,
    cogs,
    profit: sales - cogs,
  };
}
