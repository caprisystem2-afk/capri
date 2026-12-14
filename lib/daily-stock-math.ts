// Daily Stock register math (temporary fixed page, client order
// 2026-12-14). The register is DERIVED from stock_movements, the
// same single source of truth as the Stock page, so it needs no
// new table and can never disagree with available stock:
//
//   Opening(date)   = sum(qty_in - qty_out) for movements BEFORE date
//   Stock In(date)  = sum(qty_in)  for movements ON date
//   Stock Out(date) = sum(qty_out) for movements ON date
//   Remaining       = Opening + Stock In - Stock Out
//
// Carry-forward is automatic: Remaining of one day is exactly
// Opening of the next, because both are the same sum split at a
// different date. Entries made on other pages (bills/sales, Stock
// In, adjustments) are counted too — the register is the whole
// stock picture for the day, not only this page's entries.

import type { Product, StockMovement } from "./types";

export interface RegisterRow {
  product: Product;
  opening: number;
  stockIn: number;
  stockOut: number;
  remaining: number;
}

/** One register row per product (active first, then name), for
 *  the given YYYY-MM-DD date. Inactive products still show when
 *  they hold stock or moved that day, so nothing silently
 *  disappears from the register. */
export function buildRegister(
  products: Product[],
  movements: StockMovement[],
  date: string,
): RegisterRow[] {
  const byProduct = new Map<string, { opening: number; stockIn: number; stockOut: number }>();
  for (const m of movements) {
    let row = byProduct.get(m.product_id);
    if (!row) {
      row = { opening: 0, stockIn: 0, stockOut: 0 };
      byProduct.set(m.product_id, row);
    }
    if (m.date < date) row.opening += m.qty_in - m.qty_out;
    else if (m.date === date) {
      row.stockIn += m.qty_in;
      row.stockOut += m.qty_out;
    }
    // Future-dated movements belong to their own day's register.
  }

  const rows: RegisterRow[] = [];
  for (const product of products) {
    const sums = byProduct.get(product.id) ?? { opening: 0, stockIn: 0, stockOut: 0 };
    const remaining = sums.opening + sums.stockIn - sums.stockOut;
    if (!product.is_active && remaining === 0 && sums.stockIn === 0 && sums.stockOut === 0) {
      continue;
    }
    rows.push({ product, ...sums, remaining });
  }
  rows.sort((a, b) =>
    a.product.is_active === b.product.is_active
      ? a.product.name.localeCompare(b.product.name)
      : a.product.is_active
        ? -1
        : 1,
  );
  return rows;
}

/** Entries typed on the Daily Stock page itself (marked with
 *  ref_type "daily_stock"), newest last — these are the rows the
 *  page offers Edit/Delete on. Sale entries belong to bills and
 *  Stock-page entries are edited there. */
export function dailyStockEntries(
  movements: StockMovement[],
  date: string,
): StockMovement[] {
  return movements.filter((m) => m.date === date && m.ref_type === "daily_stock");
}

/** Shift a YYYY-MM-DD date by whole days (UTC, so no timezone
 *  drift across month/year ends). */
export function shiftDateISO(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Quantity display: whole numbers plain, fractions trimmed. */
export function formatQty(qty: number): string {
  const rounded = Math.round(qty * 1000) / 1000;
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 3 });
}
