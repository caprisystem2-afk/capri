// Calculations — Brief section 4 (Calculation Reference).
// All money in paisa (integer), all quantities in product units.

import {
  getExpenses,
  getInvoiceItems,
  getInvoices,
  getParties,
  getPayments,
  getProducts,
  getStockMovements,
  getVendorPayments,
} from "./db";
import { sumBillVendorPayments } from "./vendor-math";
import type { Invoice, Product } from "./types";

/** Available stock = opening stock + sum(qty_in) − sum(qty_out). */
export async function availableStock(productId: string): Promise<number> {
  const movements = await getStockMovements();
  let qty = 0;
  for (const m of movements) {
    if (m.product_id !== productId) continue;
    qty += m.qty_in - m.qty_out;
  }
  return qty;
}

/** Available stock for every product, as a map productId -> qty. */
export async function availableStockMap(): Promise<Map<string, number>> {
  const movements = await getStockMovements();
  const map = new Map<string, number>();
  for (const m of movements) {
    map.set(m.product_id, (map.get(m.product_id) ?? 0) + m.qty_in - m.qty_out);
  }
  return map;
}

/** Party remaining balance = opening balance + total bills − total payments. */
export async function partyBalance(partyId: string): Promise<number> {
  const [parties, invoices, payments] = await Promise.all([
    getParties(),
    getInvoices(),
    getPayments(),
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

/** Sum of remaining balances of all parties (dashboard "Pending Payments").
 *  One pass over one fetch of each table — the old version called
 *  partyBalance() per party, and each call re-fetched parties,
 *  invoices and payments in full (3 round trips × party count). */
export async function totalPendingPayments(): Promise<number> {
  const [parties, invoices, payments] = await Promise.all([
    getParties(),
    getInvoices(),
    getPayments(),
  ]);
  let total = 0;
  for (const p of parties) total += p.opening_balance;
  for (const inv of invoices) total += inv.bill_total;
  for (const pay of payments) total -= pay.amount;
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
    getInvoices(),
    getPayments(),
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
    getParties(),
    getInvoices(),
    getPayments(),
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
 * Expenses include active vendor payments made against bills
 * (they count as expense); standalone vendor payments against
 * old balances are payable movements only, never expenses.
 */
export async function todaySummary(dateISO: string): Promise<{
  sales: number;
  paymentsReceived: number;
  expenses: number;
  vendorPayments: number;
  cogs: number;
  profit: number;
}> {
  return rangeSummary(dateISO, dateISO);
}

/** Same figures as todaySummary, for any inclusive YYYY-MM-DD range. */
export async function rangeSummary(
  from: string,
  to: string,
): Promise<{
  sales: number;
  paymentsReceived: number;
  expenses: number;
  /** Active bill-linked vendor payments in the range (part of expenses). */
  vendorPayments: number;
  cogs: number;
  profit: number;
}> {
  const [invoices, items, payments, expenses, vendorPayments] = await Promise.all([
    getInvoices(),
    getInvoiceItems(),
    getPayments(),
    getExpenses(),
    getVendorPayments(),
  ]);
  const rangeInvoices = invoices.filter((i) => i.date >= from && i.date <= to);
  const rangeIds = new Set(rangeInvoices.map((i) => i.id));
  const sales = rangeInvoices.reduce((sum, i) => sum + i.bill_total, 0);
  const paymentsReceived = payments
    .filter((p) => p.date >= from && p.date <= to)
    .reduce((sum, p) => sum + p.amount, 0);
  const expensesTotal = expenses
    .filter((e) => e.date >= from && e.date <= to)
    .reduce((sum, e) => sum + e.amount, 0);
  // Vendor payments against bills count as expense in P&L (Smart
  // View decision): only active ones, only in the range, by
  // payment date. Standalone vendor payments (paying opening/old
  // dues) are excluded — they are a cash movement against the
  // payable only, and the goods were already counted via
  // bills/opening, so counting them again would double-count.
  const vendorPaymentsTotal = sumBillVendorPayments(
    vendorPayments.filter((p) => p.payment_date >= from && p.payment_date <= to),
  );
  const cogs = items
    .filter((it) => rangeIds.has(it.invoice_id))
    .reduce((sum, it) => sum + it.qty * it.purchase_rate_at_sale, 0);
  return {
    sales,
    paymentsReceived,
    expenses: expensesTotal + vendorPaymentsTotal,
    vendorPayments: vendorPaymentsTotal,
    cogs,
    profit: sales - cogs,
  };
}

// ---- Phase 4: report helpers (Brief section 3, module 06) ----

/**
 * Validate a YYYY-MM-DD date from a query param; fall back to the
 * default when it is missing or malformed, never crash.
 */
export function parseReportDate(raw: string | undefined, fallback: string): string {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fallback;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? fallback : raw;
}

/** First day of the month containing the given YYYY-MM-DD date. */
export function monthStartISO(dateISO: string): string {
  return `${dateISO.slice(0, 7)}-01`;
}

/**
 * Order a from/to pair so from <= to (a user picking the range
 * backwards still gets the report they meant).
 */
export function orderRange(from: string, to: string): { from: string; to: string } {
  return from <= to ? { from, to } : { from: to, to: from };
}

export interface ProfitLoss {
  /** Sum of invoice bill totals in the range (sales value, not cash). */
  sales: number;
  /** Sum over invoice items in range of qty × purchase_rate_at_sale. */
  cogs: number;
  gross: number;
  /** All expenses in the range, including bill-linked vendor payments. */
  expenses: number;
  /** Active bill-linked vendor payments in the range — part of expenses above,
   *  exposed separately so the P&L page can show its own line. */
  vendorPayments: number;
  net: number;
  /** Cash actually received in the range — informational only, never
   *  mixed into profit (Brief section 3, module 06). */
  paymentsReceived: number;
}

/**
 * Profit & Loss for a date range (Brief section 4):
 *   gross = sales − COGS, net = gross − expenses.
 * COGS comes from purchase_rate_at_sale stored on each invoice item,
 * so changing a product's purchase rate later never rewrites old
 * profit (Brief section 6). Vendor payments against bills count
 * as expense; standalone payments against old balances do not.
 */
export async function profitLoss(from: string, to: string): Promise<ProfitLoss> {
  const s = await rangeSummary(from, to);
  return {
    sales: s.sales,
    cogs: s.cogs,
    gross: s.sales - s.cogs,
    expenses: s.expenses,
    vendorPayments: s.vendorPayments,
    net: s.sales - s.cogs - s.expenses,
    paymentsReceived: s.paymentsReceived,
  };
}

export interface StockReportRow {
  product: Product;
  /** Available quantity, derived from stock_movements. */
  qty: number;
  /** True when qty is at or below the product's low-stock level. */
  low: boolean;
}

/** One row per product (all products, as on /stock). Products carry
 *  no rates any more, so there is no stock value. */
export async function stockReportRows(): Promise<StockReportRow[]> {
  const [products, stockMap] = await Promise.all([
    getProducts(),
    availableStockMap(),
  ]);
  return products.map((p) => {
    const qty = stockMap.get(p.id) ?? 0;
    return {
      product: p,
      qty,
      low: p.low_stock_level !== null && qty <= p.low_stock_level,
    };
  });
}

export interface OutstandingRow {
  party: import("./types").Party;
  /** Sum of bill totals for this party (all time). */
  totalBills: number;
  /** Sum of payments received from this party (all time). */
  paymentsReceived: number;
  /** opening + bills − payments; negative means the party paid in advance. */
  balance: number;
}

/** Outstanding balance for every party, one row each.
 *  One pass over one fetch of each table (the old version made
 *  5 full-table fetches per party). */
export async function partyOutstandingRows(): Promise<OutstandingRow[]> {
  const [parties, invoices, payments] = await Promise.all([
    getParties(),
    getInvoices(),
    getPayments(),
  ]);
  const bills = new Map<string, number>();
  for (const inv of invoices) {
    bills.set(inv.party_id, (bills.get(inv.party_id) ?? 0) + inv.bill_total);
  }
  const received = new Map<string, number>();
  for (const pay of payments) {
    received.set(pay.party_id, (received.get(pay.party_id) ?? 0) + pay.amount);
  }
  return parties.map((party) => {
    const totalBills = bills.get(party.id) ?? 0;
    const paymentsReceived = received.get(party.id) ?? 0;
    return {
      party,
      totalBills,
      paymentsReceived,
      balance: party.opening_balance + totalBills - paymentsReceived,
    };
  });
}
