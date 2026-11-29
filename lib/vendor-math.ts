// Vendor arithmetic — pure logic only (no DB, no request code), so
// it is unit-testable without Supabase. Money is integer paisa
// everywhere, quantities may be fractional (2.5 kg). Mirrors the
// Smart View vendors module: a bill's vendor cost is the sum of its
// lines' purchase values, vendor payments count against it, and
// vendor payments count as expense in P&L.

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
 * payments count. Same formula the Vendors page has always used —
 * shared so the page and the Excel export can never disagree.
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

/** Still owed to a vendor: cost minus paid, never negative. */
export function vendorPending(totals: VendorTotals): number {
  return Math.max(0, totals.cost - totals.paid);
}
