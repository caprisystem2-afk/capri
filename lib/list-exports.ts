// Excel exports for the two payment lists — pure logic only (no DB,
// no request code), so it is unit-testable without Supabase. Money
// is integer paisa in the app; sheets hold plain rupees, so the
// numbers are readable and summable in Excel. Each export matches
// what its page shows by default: Outstanding lists parties with
// balance > 0, Vendors lists every vendor with its pending.

import * as XLSX from "xlsx";
import type { OutstandingRow } from "./calc";
import type { Vendor } from "./types";
import { vendorPending, type VendorTotals } from "./vendor-math";

/** Paisa → rupees, as a plain number for the sheet. */
function rs(paisa: number): number {
  return paisa / 100;
}

// ---- Outstanding (clients who still owe us) ----

export const OUTSTANDING_EXCEL_SHEET_NAME = "Outstanding";

/** Column headings, in order — the same columns the report shows. */
export const OUTSTANDING_EXCEL_HEADERS = [
  "Party",
  "Total Bills (Rs)",
  "Payments Received (Rs)",
  "Remaining Balance (Rs)",
] as const;

/**
 * Export rows: the header first, then one row per party with
 * balance > 0 (largest balance first, like the report), then a
 * Total row. An empty list returns headers only.
 */
export function buildOutstandingExportRows(rows: OutstandingRow[]): unknown[][] {
  const shown = [...rows]
    .filter((r) => r.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const out: unknown[][] = [[...OUTSTANDING_EXCEL_HEADERS]];
  for (const r of shown) {
    out.push([
      r.party.name,
      rs(r.totalBills),
      rs(r.paymentsReceived),
      rs(r.balance),
    ]);
  }
  if (shown.length > 0) {
    out.push([
      "Total",
      rs(shown.reduce((sum, r) => sum + r.totalBills, 0)),
      rs(shown.reduce((sum, r) => sum + r.paymentsReceived, 0)),
      rs(shown.reduce((sum, r) => sum + r.balance, 0)),
    ]);
  }
  return out;
}

/** A ready-to-write workbook with the single "Outstanding" sheet. */
export function buildOutstandingExportWorkbook(
  rows: OutstandingRow[],
): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(buildOutstandingExportRows(rows));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, OUTSTANDING_EXCEL_SHEET_NAME);
  return workbook;
}

// ---- Vendors (suppliers we still owe) ----

export const VENDORS_EXCEL_SHEET_NAME = "Vendors";

/** Column headings, in order — the same columns the Vendors page shows. */
export const VENDORS_EXCEL_HEADERS = [
  "Name",
  "Company",
  "Phone",
  "Status",
  "Total cost (Rs)",
  "Total paid (Rs)",
  "Total pending (Rs)",
  "Bills",
] as const;

/**
 * Export rows: the header first, then one row per vendor (in the
 * same order as the Vendors page), then a Total row. Pending is
 * clamped at 0, like the page. An empty list returns headers only.
 */
export function buildVendorsExportRows(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): unknown[][] {
  const out: unknown[][] = [[...VENDORS_EXCEL_HEADERS]];
  let totalCost = 0;
  let totalPaid = 0;
  let totalPending = 0;
  let totalRecords = 0;
  for (const v of vendors) {
    const totals = totalsByVendor.get(v.id) ?? { cost: 0, paid: 0, records: 0 };
    const pending = vendorPending(totals);
    out.push([
      v.name,
      v.company_name ?? "",
      v.phone ?? "",
      v.is_active ? "Active" : "Deactivated",
      rs(totals.cost),
      rs(totals.paid),
      rs(pending),
      totals.records,
    ]);
    totalCost += totals.cost;
    totalPaid += totals.paid;
    totalPending += pending;
    totalRecords += totals.records;
  }
  if (vendors.length > 0) {
    out.push([
      "Total",
      "",
      "",
      "",
      rs(totalCost),
      rs(totalPaid),
      rs(totalPending),
      totalRecords,
    ]);
  }
  return out;
}

/** A ready-to-write workbook with the single "Vendors" sheet. */
export function buildVendorsExportWorkbook(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(buildVendorsExportRows(vendors, totalsByVendor));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, VENDORS_EXCEL_SHEET_NAME);
  return workbook;
}
