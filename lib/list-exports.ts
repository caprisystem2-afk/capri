// Excel exports for the payment lists and the stock sheet — pure
// logic only (no DB, no request code), so it is unit-testable
// without Supabase. Money is integer paisa in the app; sheets hold
// plain rupees, so the numbers are readable and summable in Excel.
// Each export matches what its page shows: Outstanding lists parties
// with balance > 0, Vendors lists every vendor with its pending,
// Payable lists only the vendors still owed money, and the Stock
// Sheet lists active products with the quantity in hand.

import * as XLSX from "xlsx";
import type { OutstandingRow } from "./calc";
import type { Product, Vendor } from "./types";
import { vendorClosingBalance, type VendorTotals } from "./vendor-math";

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
 * The receivable list: parties that still owe the business money
 * (balance > 0), largest balance first. Shared by the Parties page
 * section and the Outstanding export so the two never disagree.
 */
export function receivableRows(rows: OutstandingRow[]): OutstandingRow[] {
  return [...rows]
    .filter((r) => r.balance > 0)
    .sort((a, b) => b.balance - a.balance);
}

/**
 * Export rows: the header first, then one row per party with
 * balance > 0 (largest balance first, like the report), then a
 * Total row. An empty list returns headers only.
 */
export function buildOutstandingExportRows(rows: OutstandingRow[]): unknown[][] {
  const shown = receivableRows(rows);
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
  "Opening Balance (Rs)",
  "Total Purchases (Rs)",
  "Paid (Rs)",
  "Closing Balance — Payable (Rs)",
  "Bills",
] as const;

/**
 * Export rows: the header first, then one row per vendor (in the
 * same order as the Vendors page), then a Total row. The closing
 * balance is opening + purchases − paid (paid counts bill-linked
 * and standalone payments, never below 0), like the page. An empty
 * list returns headers only.
 */
export function buildVendorsExportRows(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): unknown[][] {
  const out: unknown[][] = [[...VENDORS_EXCEL_HEADERS]];
  let totalOpening = 0;
  let totalCost = 0;
  let totalPaid = 0;
  let totalClosing = 0;
  let totalRecords = 0;
  for (const v of vendors) {
    const totals = totalsByVendor.get(v.id) ?? { cost: 0, paid: 0, records: 0 };
    const closing = vendorClosingBalance(v.opening_balance, totals);
    out.push([
      v.name,
      v.company_name ?? "",
      v.phone ?? "",
      v.is_active ? "Active" : "Deactivated",
      rs(v.opening_balance),
      rs(totals.cost),
      rs(totals.paid),
      rs(closing),
      totals.records,
    ]);
    totalOpening += v.opening_balance;
    totalCost += totals.cost;
    totalPaid += totals.paid;
    totalClosing += closing;
    totalRecords += totals.records;
  }
  if (vendors.length > 0) {
    out.push([
      "Total",
      "",
      "",
      "",
      rs(totalOpening),
      rs(totalCost),
      rs(totalPaid),
      rs(totalClosing),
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

// ---- Payable (suppliers we still owe) ----

export const PAYABLE_EXCEL_SHEET_NAME = "Payable";

/** Column headings, in order — the same columns the Payable list shows. */
export const PAYABLE_EXCEL_HEADERS = [
  "Name",
  "Company",
  "Phone",
  "Opening Balance (Rs)",
  "Total Purchases (Rs)",
  "Paid (Rs)",
  "Amount Payable (Rs)",
  "Bills",
] as const;

/** One vendor the business still owes money to. */
export interface PayableVendor {
  vendor: Vendor;
  totals: VendorTotals;
  /** Closing balance (payable): opening + purchases − paid. */
  closing: number;
}

/**
 * The payable list: vendors whose closing balance is above 0
 * (money still to pay them, opening balance included), largest
 * amount first. Shared by the Vendors page section and the
 * Payable export so the two never disagree.
 */
export function payableVendors(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): PayableVendor[] {
  return vendors
    .map((vendor) => {
      const totals = totalsByVendor.get(vendor.id) ?? { cost: 0, paid: 0, records: 0 };
      return { vendor, totals, closing: vendorClosingBalance(vendor.opening_balance, totals) };
    })
    .filter((p) => p.closing > 0)
    .sort((a, b) => b.closing - a.closing);
}

/**
 * Export rows: the header first, then one row per vendor still owed
 * money (largest amount first), then a Total row. An empty list
 * returns headers only.
 */
export function buildPayableExportRows(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): unknown[][] {
  const shown = payableVendors(vendors, totalsByVendor);
  const out: unknown[][] = [[...PAYABLE_EXCEL_HEADERS]];
  for (const p of shown) {
    out.push([
      p.vendor.name,
      p.vendor.company_name ?? "",
      p.vendor.phone ?? "",
      rs(p.vendor.opening_balance),
      rs(p.totals.cost),
      rs(p.totals.paid),
      rs(p.closing),
      p.totals.records,
    ]);
  }
  if (shown.length > 0) {
    out.push([
      "Total",
      "",
      "",
      rs(shown.reduce((sum, p) => sum + p.vendor.opening_balance, 0)),
      rs(shown.reduce((sum, p) => sum + p.totals.cost, 0)),
      rs(shown.reduce((sum, p) => sum + p.totals.paid, 0)),
      rs(shown.reduce((sum, p) => sum + p.closing, 0)),
      shown.reduce((sum, p) => sum + p.totals.records, 0),
    ]);
  }
  return out;
}

/** A ready-to-write workbook with the single "Payable" sheet. */
export function buildPayableExportWorkbook(
  vendors: Vendor[],
  totalsByVendor: Map<string, VendorTotals>,
): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(buildPayableExportRows(vendors, totalsByVendor));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, PAYABLE_EXCEL_SHEET_NAME);
  return workbook;
}

// ---- Stock sheet ----

export const STOCK_SHEET_NAME = "Stock Sheet";

/** Column headings, in order — the same columns the Stock Sheet shows. */
export const STOCK_SHEET_HEADERS = [
  "Sr. #",
  "Product",
  "Code",
  "Unit",
  "Available Qty",
  "Status",
] as const;

/** One stock-sheet line: an active product with its quantity in hand. */
export interface StockSheetRow {
  product: Product;
  qty: number;
  low: boolean;
}

/**
 * The stock-sheet lines: active products only, sorted by name, with
 * the available quantity and a low-stock flag. Shared by the Stock
 * page total and the Stock Sheet export.
 */
export function stockSheetRows(
  products: Product[],
  stockMap: Map<string, number>,
): StockSheetRow[] {
  return products
    .filter((p) => p.is_active)
    .map((product) => {
      const qty = stockMap.get(product.id) ?? 0;
      const low = product.low_stock_level !== null && qty <= product.low_stock_level;
      return { product, qty, low };
    })
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
}

/**
 * Stock-sheet rows: business name, title and date first, then the
 * column headings, one row per active product, then a Total row
 * with the total quantity in hand.
 */
export function buildStockSheetRows(
  products: Product[],
  stockMap: Map<string, number>,
  businessName: string,
  dateLabel: string,
): unknown[][] {
  const shown = stockSheetRows(products, stockMap);
  const out: unknown[][] = [
    [businessName],
    ["Stock Sheet"],
    [`Date: ${dateLabel}`],
    [],
    [...STOCK_SHEET_HEADERS],
  ];
  shown.forEach((r, i) => {
    out.push([
      i + 1,
      r.product.name,
      r.product.code,
      r.product.unit,
      r.qty,
      r.low ? "Low stock" : "OK",
    ]);
  });
  if (shown.length > 0) {
    out.push(["", "Total", "", "", shown.reduce((sum, r) => sum + r.qty, 0), ""]);
  }
  return out;
}

/** A ready-to-write workbook with the single "Stock Sheet" sheet. */
export function buildStockSheetWorkbook(
  products: Product[],
  stockMap: Map<string, number>,
  businessName: string,
  dateLabel: string,
): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(
    buildStockSheetRows(products, stockMap, businessName, dateLabel),
  );
  sheet["!cols"] = [
    { wch: 5 },
    { wch: 23 },
    { wch: 10 },
    { wch: 7 },
    { wch: 12 },
    { wch: 10 },
  ];
  // Print on one A4 landscape page wide, however long the list is.
  sheet["!pageSetup"] = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  sheet["!sheetPr"] = { pageSetUpPr: { fitToPage: true } };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, STOCK_SHEET_NAME);
  return workbook;
}
