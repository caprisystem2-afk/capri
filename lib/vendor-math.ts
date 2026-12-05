// Vendor arithmetic — pure logic only (no DB, no request code), so
// it is unit-testable without Supabase. Money is integer paisa
// everywhere, quantities may be fractional (2.5 kg). Mirrors the
// Smart View vendors module: a bill's vendor cost is the sum of its
// lines' purchase values, vendor payments count against it, and
// bill-linked vendor payments count as expense in P&L. A standalone
// vendor payment (no bill — paying opening/old dues) reduces the
// payable only; it is never an expense (see lib/calc.ts).

import { formatRs } from "./money";

/** One invoice line, for the vendor-cost sum. */
export interface VendorCostLine {
  qty: number;
  /** Per-unit purchase value, stored as purchase_rate_at_sale. */
  purchase_rate_at_sale: number;
}

/** A vendor payment, for the active-only sums. */
export interface VendorPaymentLike {
  amount: number;
  status: "active" | "voided";
}

/** Sum of ACTIVE vendor payments only (voided payments excluded). */
export function sumActiveVendorPayments(
  payments: VendorPaymentLike[],
): number {
  return payments
    .filter((p) => p.status === "active")
    .reduce((sum, p) => sum + p.amount, 0);
}

/** A vendor payment with its bill link, for the P&L sum. */
export interface BillVendorPaymentLike extends VendorPaymentLike {
  /** The bill paid against; null for a standalone payment. */
  invoice_id: string | null;
}

/**
 * Sum of ACTIVE vendor payments made against bills only. This is
 * the P&L expense figure: bill payments count as expense, while a
 * standalone payment (paying opening/old dues) is a cash movement
 * against the payable only — the goods were already counted via
 * bills/opening, so it must never become an expense or COGS entry.
 */
export function sumBillVendorPayments(
  payments: BillVendorPaymentLike[],
): number {
  return payments
    .filter((p) => p.status === "active" && p.invoice_id !== null)
    .reduce((sum, p) => sum + p.amount, 0);
}

/**
 * A bill's vendor cost: sum over its lines of qty × per-unit
 * purchase value. Same formula the Vendors pages use.
 */
export function billVendorCost(items: VendorCostLine[]): number {
  return items.reduce(
    (sum, it) => sum + it.qty * it.purchase_rate_at_sale,
    0,
  );
}

/**
 * Still owed to the vendor for a bill: vendor cost minus active
 * vendor payments, never negative. 0 when the bill has no vendor cost.
 */
export function vendorPendingForBill(
  cost: number,
  payments: VendorPaymentLike[],
): number {
  return Math.max(0, cost - sumActiveVendorPayments(payments));
}

/** The exact message a vendor payment above the remaining balance
 *  is refused with. Overpayments are blocked, never recorded. */
export function overpaymentMessage(amount: number, pending: number): string {
  return (
    `Vendor payment of ${formatRs(amount)} is more than the ` +
    `remaining vendor balance of ${formatRs(pending)}. ` +
    `Overpayments are blocked.`
  );
}

/** The exact message a standalone vendor payment (no bill) above
 *  the closing balance (payable) is refused with. */
export function standaloneOverpaymentMessage(
  amount: number,
  closing: number,
): string {
  return (
    `Vendor payment of ${formatRs(amount)} is more than the ` +
    `closing balance (payable) of ${formatRs(closing)}. ` +
    `Overpayments are blocked.`
  );
}

/** Per-vendor totals, for the Vendors list and its Excel export. */
export interface VendorTotals {
  cost: number;
  paid: number;
  records: number;
}

export interface VendorTotalsInvoice {
  id: string;
  vendor_id: string | null;
}

export interface VendorTotalsItem {
  invoice_id: string;
  qty: number;
  purchase_rate_at_sale: number;
}

export interface VendorTotalsPayment {
  vendor_id: string;
  amount: number;
  status: "active" | "voided";
}

/**
 * Totals per vendor from the bills and the vendor payments. A bill's
 * vendor cost is the sum of its lines' purchase values; only active
 * payments count — bill-linked and standalone (no-bill) alike, since
 * both reduce what is owed to the vendor. Same formula the Vendors
 * page has always used — shared so the page and the Excel export
 * can never disagree.
 */
export function vendorTotals(
  invoices: VendorTotalsInvoice[],
  items: VendorTotalsItem[],
  payments: VendorTotalsPayment[],
): Map<string, VendorTotals> {
  const costByInvoice = new Map<string, number>();
  for (const it of items) {
    costByInvoice.set(
      it.invoice_id,
      (costByInvoice.get(it.invoice_id) ?? 0) +
        it.qty * it.purchase_rate_at_sale,
    );
  }
  const totals = new Map<string, VendorTotals>();
  for (const inv of invoices) {
    if (!inv.vendor_id) continue;
    const entry = totals.get(inv.vendor_id) ?? { cost: 0, paid: 0, records: 0 };
    entry.cost += costByInvoice.get(inv.id) ?? 0;
    entry.records += 1;
    totals.set(inv.vendor_id, entry);
  }
  for (const p of payments) {
    if (p.status !== "active") continue;
    const entry = totals.get(p.vendor_id) ?? { cost: 0, paid: 0, records: 0 };
    entry.paid += p.amount;
    totals.set(p.vendor_id, entry);
  }
  return totals;
}

/** Still owed on a vendor's bills: cost minus paid, never negative. */
export function vendorPending(totals: VendorTotals): number {
  return Math.max(0, totals.cost - totals.paid);
}

/**
 * A vendor's closing balance (payable): opening balance + total
 * purchases − payments made (bill-linked and standalone together).
 * While only bill payments exist this equals opening + bill
 * pending, so it reconciles with the Payments Payable list; a
 * standalone payment also pays down the opening balance, so the
 * closing can fall below the opening — but never below 0, because
 * payments above the closing balance are blocked.
 */
export function vendorClosingBalance(
  openingBalance: number,
  totals: VendorTotals,
): number {
  return Math.max(0, openingBalance + totals.cost - totals.paid);
}

/** One vendor-ledger row: opening, a purchase (bill) or a payment. */
export interface VendorLedgerRow {
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Purchase value added by a bill, in paisa; 0 on other rows. */
  purchase: number;
  /** Payment made to the vendor, in paisa; 0 on other rows. */
  payment: number;
  /** Running payable balance after this row, in paisa. */
  balance: number;
}

export interface VendorLedgerBill {
  date: string;
  created_at: string;
  invoice_no: string;
  /** The bill's vendor cost (sum of line purchase values), paisa. */
  cost: number;
}

export interface VendorLedgerPayment {
  payment_date: string;
  created_at: string;
  amount: number;
  status: "active" | "voided";
  /** Invoice number of the bill paid against; null for a
   *  standalone payment (shown as a plain "Payment" row, like the
   *  party ledger shows its standalone payments). */
  invoice_no: string | null;
}

/**
 * The vendor ledger, DERIVED from opening balance + bills +
 * payments — the vendor mirror of the party ledger, so it can
 * never drift from the bills and payments. Rows are date-wise,
 * oldest first; the last row's balance is the closing balance
 * (payable). Voided payments never move the balance (they stay
 * visible, struck through, in the payment history instead).
 */
export function buildVendorLedger(
  openingBalance: number,
  openingDate: string,
  bills: VendorLedgerBill[],
  payments: VendorLedgerPayment[],
): VendorLedgerRow[] {
  const rows: VendorLedgerRow[] = [];
  let balance = openingBalance;
  rows.push({
    date: openingDate,
    description: "Opening Balance",
    purchase: openingBalance,
    payment: 0,
    balance,
  });

  const events: {
    date: string;
    created_at: string;
    description: string;
    purchase: number;
    payment: number;
  }[] = [];
  for (const bill of bills) {
    events.push({
      date: bill.date,
      created_at: bill.created_at,
      description: `Bill #${bill.invoice_no}`,
      purchase: bill.cost,
      payment: 0,
    });
  }
  for (const pay of payments) {
    if (pay.status !== "active") continue;
    events.push({
      date: pay.payment_date,
      created_at: pay.created_at,
      description: pay.invoice_no
        ? `Payment — Bill #${pay.invoice_no}`
        : "Payment",
      purchase: 0,
      payment: pay.amount,
    });
  }
  events.sort((a, b) =>
    a.date === b.date
      ? a.created_at.localeCompare(b.created_at)
      : a.date.localeCompare(b.date),
  );
  for (const e of events) {
    balance += e.purchase - e.payment;
    rows.push({
      date: e.date,
      description: e.description,
      purchase: e.purchase,
      payment: e.payment,
      balance,
    });
  }
  return rows;
}
