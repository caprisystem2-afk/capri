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
