// Calculations — Brief section 4 (Calculation Reference).
// All money in paisa (integer), all quantities in product units.

import { readTable } from "./store";
import type { Invoice, Product } from "./types";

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
 * Next sequential invoice number for a prefix, e.g. "INV-0001".
 * Never reused: it is max(existing numbers, lastIssued) + 1. lastIssued
 * is the highest number ever handed out (kept in settings), so deleting
 * the latest bill does not free its number (Brief section 6).
 */
export function nextInvoiceNo(
  prefix: string,
  invoices: Invoice[],
  lastIssued = 0,
): string {
  let max = lastIssued;
  for (const inv of invoices) {
    const m = inv.invoice_no.match(/(\d+)\s*$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(4, "0")}`;
}

/** Total bills and total payments received for one party. */
export async function partyTotals(partyId: string): Promise<{
  totalBills: number;
  paymentsReceived: number;
}> {
  const [invoices, payments] = await Promise.all([
    readTable("invoices"),
    readTable("payments"),
  ]);
  let totalBills = 0;
  for (const inv of invoices) {
    if (inv.party_id === partyId) totalBills += inv.bill_total;
  }
  let paymentsReceived = 0;
  for (const pay of payments) {
    if (pay.party_id === partyId) paymentsReceived += pay.amount;
  }
  return { totalBills, paymentsReceived };
}

export interface LedgerRow {
  date: string;
  description: string;
  /** Bill amount (debit) in paisa, 0 when this row is not a bill. */
  debit: number;
  /** Payment amount (credit) in paisa, 0 when this row is not a payment. */
  credit: number;
  /** Running balance after this row, in paisa. */
  balance: number;
}

/**
 * Party ledger, DERIVED from opening balance + invoices + payments
 * (Brief section 3, module 04). Never a separate table, so it can never
 * drift from the bills and payments. Payments made on a bill appear once,
 * linked to that invoice. Rows are date-wise, oldest first.
 */
export async function partyLedger(partyId: string): Promise<LedgerRow[]> {
  const [parties, invoices, payments] = await Promise.all([
    readTable("parties"),
    readTable("invoices"),
    readTable("payments"),
  ]);
  const party = parties.find((p) => p.id === partyId);
  if (!party) return [];

  const rows: LedgerRow[] = [];
  let balance = party.opening_balance;
  rows.push({
    date: party.created_at.slice(0, 10),
    description: "Opening Balance",
    debit: party.opening_balance,
    credit: 0,
    balance,
  });

  // One dated event per bill and per payment, oldest first.
  const events: { date: string; created_at: string; description: string; debit: number; credit: number }[] = [];
  for (const inv of invoices) {
    if (inv.party_id !== partyId) continue;
    events.push({
      date: inv.date,
      created_at: inv.created_at,
      description: `Bill #${inv.invoice_no}`,
      debit: inv.bill_total,
      credit: 0,
    });
  }
  for (const pay of payments) {
    if (pay.party_id !== partyId) continue;
    const inv = pay.invoice_id
      ? invoices.find((i) => i.id === pay.invoice_id)
      : undefined;
    events.push({
      date: pay.date,
      created_at: pay.created_at,
      description: inv ? `Payment — Bill #${inv.invoice_no}` : "Payment",
      debit: 0,
      credit: pay.amount,
    });
  }
  events.sort((a, b) =>
    a.date === b.date
      ? a.created_at.localeCompare(b.created_at)
      : a.date.localeCompare(b.date),
  );
  for (const e of events) {
    balance += e.debit - e.credit;
    rows.push({ date: e.date, description: e.description, debit: e.debit, credit: e.credit, balance });
  }
  return rows;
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
