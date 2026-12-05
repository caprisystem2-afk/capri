// Pure-node fixtures for the Outstanding + Vendors Excel exports.
// No browser, no database, no credentials: imports the app's own
// lib modules (Node 24 strips their types directly) and checks the
// sheets the user asked for last night — the client list (payments
// to receive) and the supplier list (payments to pay).
//  1. Outstanding: only balance > 0, largest first, rupees not paisa,
//     Total row sums, empty list returns headers only
//  2. Vendors: closing = opening + purchases − paid (paid counts
//     bill-linked and standalone payments, never below 0), voided
//     payments excluded, deactivated vendors marked, Total row
//     sums, empty list returns headers only
//  3. vendorTotals(): bill cost is qty × purchase value, bills
//     without a vendor are skipped
// Exits non-zero on any failure.
// Run:  NODE_PATH=$PWD/node_modules node --import ./tests/ts-register.mjs tests/list-exports.mjs

import * as XLSX from "xlsx";
import {
  OUTSTANDING_EXCEL_HEADERS,
  OUTSTANDING_EXCEL_SHEET_NAME,
  PAYABLE_EXCEL_HEADERS,
  PAYABLE_EXCEL_SHEET_NAME,
  STOCK_SHEET_HEADERS,
  STOCK_SHEET_NAME,
  VENDORS_EXCEL_HEADERS,
  VENDORS_EXCEL_SHEET_NAME,
  buildOutstandingExportRows,
  buildOutstandingExportWorkbook,
  buildPayableExportRows,
  buildPayableExportWorkbook,
  buildStockSheetRows,
  buildStockSheetWorkbook,
  buildVendorsExportRows,
  buildVendorsExportWorkbook,
  payableVendors,
  receivableRows,
  stockSheetRows,
} from "../lib/list-exports";
import { vendorTotals } from "../lib/vendor-math";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}
function eq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- Outstanding ----

const outstandingRows = [
  { party: { name: "Ali Traders" }, totalBills: 3500000, paymentsReceived: 1000000, balance: 2500000 },
  { party: { name: "Bilal Store" }, totalBills: 500000, paymentsReceived: 500000, balance: 0 },
  { party: { name: "Chaudhry Sons" }, totalBills: 200000, paymentsReceived: 500000, balance: -300000 },
  { party: { name: "Danish Traders" }, totalBills: 800000, paymentsReceived: 300000, balance: 500000 },
];

const oRows = buildOutstandingExportRows(outstandingRows);
check(
  "outstanding headers are the report columns",
  eq(oRows[0], [...OUTSTANDING_EXCEL_HEADERS]),
  JSON.stringify(oRows[0]),
);
check(
  "outstanding keeps only balance > 0 (paid-up and credit parties out)",
  oRows.length === 4,
  `${oRows.length} rows`,
);
check(
  "outstanding is largest balance first",
  oRows[1][0] === "Ali Traders" && oRows[2][0] === "Danish Traders",
  JSON.stringify(oRows.map((r) => r[0])),
);
check(
  "outstanding amounts are rupees, not paisa",
  eq(oRows[1], ["Ali Traders", 35000, 10000, 25000]),
  JSON.stringify(oRows[1]),
);
check(
  "outstanding Total row sums the shown rows",
  eq(oRows[3], ["Total", 43000, 13000, 30000]),
  JSON.stringify(oRows[3]),
);
check(
  "outstanding empty list returns headers only",
  eq(buildOutstandingExportRows([]), [[...OUTSTANDING_EXCEL_HEADERS]]),
);
check(
  "outstanding workbook has the Outstanding sheet",
  buildOutstandingExportWorkbook(outstandingRows).SheetNames.includes(
    OUTSTANDING_EXCEL_SHEET_NAME,
  ),
);

// ---- Vendors ----

const vendors = [
  { id: "v1", name: "Umar Ahmad", company_name: "Tricky Tech", phone: "03001234567", opening_balance: 500000, is_active: true },
  { id: "v2", name: "Old Supplier", company_name: null, phone: null, opening_balance: 0, is_active: false },
  { id: "v3", name: "No Bills Yet", company_name: "Fresh Co", phone: "03007654321", opening_balance: 0, is_active: true },
];
const invoices = [
  { id: "inv1", vendor_id: "v1" },
  { id: "inv2", vendor_id: "v1" },
  { id: "inv3", vendor_id: null },
  { id: "inv4", vendor_id: "v2" },
];
const items = [
  { invoice_id: "inv1", qty: 100, purchase_rate_at_sale: 12000 },
  { invoice_id: "inv2", qty: 10, purchase_rate_at_sale: 5000 },
  { invoice_id: "inv3", qty: 5, purchase_rate_at_sale: 99900 },
  { invoice_id: "inv4", qty: 2, purchase_rate_at_sale: 10000 },
];
const payments = [
  { vendor_id: "v1", amount: 1000000, status: "active" },
  { vendor_id: "v1", amount: 500000, status: "voided" },
  { vendor_id: "v2", amount: 30000, status: "active" },
];

const totals = vendorTotals(invoices, items, payments);
check(
  "vendorTotals: bill cost is qty × purchase value (100×120 + 10×50)",
  totals.get("v1").cost === 1250000 && totals.get("v1").records === 2,
  JSON.stringify(totals.get("v1")),
);
check(
  "vendorTotals: bills without a vendor are skipped (only v1 and v2 have totals)",
  totals.size === 2,
  `${totals.size} vendors`,
);
check(
  "vendorTotals: only active payments count",
  totals.get("v1").paid === 1000000,
  `${totals.get("v1").paid}`,
);

const vRows = buildVendorsExportRows(vendors, totals);
check(
  "vendors headers are the page columns",
  eq(vRows[0], [...VENDORS_EXCEL_HEADERS]),
  JSON.stringify(vRows[0]),
);
check(
  "vendors row shows rupees and the closing balance (5000 opening + 12500 purchases − 10000 paid = 7500 payable)",
  eq(vRows[1], ["Umar Ahmad", "Tricky Tech", "03001234567", "Active", 5000, 12500, 10000, 7500, 2]),
  JSON.stringify(vRows[1]),
);
check(
  "vendors closing is 0 when paid passes purchases (0 opening, 200 purchases, 300 paid)",
  eq(vRows[2], ["Old Supplier", "", "", "Deactivated", 0, 200, 300, 0, 1]),
  JSON.stringify(vRows[2]),
);
check(
  "vendors with no bills show zeros",
  eq(vRows[3], ["No Bills Yet", "Fresh Co", "03007654321", "Active", 0, 0, 0, 0, 0]),
  JSON.stringify(vRows[3]),
);
check(
  "vendors Total row sums opening, purchases, paid, closing and bills",
  eq(vRows[4], ["Total", "", "", "", 5000, 12700, 10300, 7500, 3]),
  JSON.stringify(vRows[4]),
);
check(
  "vendors empty list returns headers only",
  eq(buildVendorsExportRows([], new Map()), [[...VENDORS_EXCEL_HEADERS]]),
);
check(
  "vendors workbook has the Vendors sheet",
  buildVendorsExportWorkbook(vendors, totals).SheetNames.includes(
    VENDORS_EXCEL_SHEET_NAME,
  ),
);

// Standalone payments (no bill — paying old dues) count in Paid and
// can take the closing below the opening balance, down to 0.
const standaloneVendors = [
  { id: "v9", name: "Scenario Supplier", company_name: "Scenario Co", phone: "03003334444", opening_balance: 500000, is_active: true },
];
const standaloneTotals = vendorTotals(
  [{ id: "inv9", vendor_id: "v9" }],
  [{ invoice_id: "inv9", qty: 100, purchase_rate_at_sale: 190000 }],
  [
    { vendor_id: "v9", amount: 5000000, status: "active" },
    { vendor_id: "v9", amount: 4500000, status: "active" },
  ],
);
const standaloneRows = buildVendorsExportRows(standaloneVendors, standaloneTotals);
check(
  "vendors export Paid includes the standalone payment (95,000) and closing is 100,000",
  eq(standaloneRows[1], ["Scenario Supplier", "Scenario Co", "03003334444", "Active", 5000, 190000, 95000, 100000, 1]),
  JSON.stringify(standaloneRows[1]),
);
const sPayable = buildPayableExportRows(standaloneVendors, standaloneTotals);
check(
  "payable export shows the standalone-paid vendor at 100,000",
  eq(sPayable[1], ["Scenario Supplier", "Scenario Co", "03003334444", 5000, 190000, 95000, 100000, 1]),
  JSON.stringify(sPayable[1]),
);
const settledTotals = vendorTotals(
  [{ id: "inv9", vendor_id: "v9" }],
  [{ invoice_id: "inv9", qty: 100, purchase_rate_at_sale: 190000 }],
  [
    { vendor_id: "v9", amount: 5000000, status: "active" },
    { vendor_id: "v9", amount: 14500000, status: "active" },
  ],
);
check(
  "payable list drops the vendor once opening + bills are fully paid (closing 0)",
  payableVendors(standaloneVendors, settledTotals).length === 0,
);

// A workbook written to bytes parses back with the same rows.
const bytes = XLSX.write(buildOutstandingExportWorkbook(outstandingRows), {
  type: "buffer",
  bookType: "xlsx",
});
const parsed = XLSX.read(bytes, { type: "buffer" });
const sheetRows = XLSX.utils.sheet_to_json(parsed.Sheets[OUTSTANDING_EXCEL_SHEET_NAME], {
  header: 1,
});
check(
  "outstanding workbook round-trips through real xlsx bytes",
  eq(sheetRows, oRows),
);

// ---- Receivable list (Parties page section) ----

const receivable = receivableRows(outstandingRows);
check(
  "receivable list keeps only balance > 0, largest first",
  eq(receivable.map((r) => r.party.name), ["Ali Traders", "Danish Traders"]),
  JSON.stringify(receivable.map((r) => r.party.name)),
);
check(
  "receivable total is the sum of the shown balances (25000 + 5000)",
  receivable.reduce((sum, r) => sum + r.balance, 0) === 3000000,
);

// ---- Payable list (Vendors page section + export) ----

const payable = payableVendors(vendors, totals);
check(
  "payable list keeps only closing > 0 (overpaid and no-bill vendors out)",
  eq(payable.map((p) => p.vendor.name), ["Umar Ahmad"]),
  JSON.stringify(payable.map((p) => p.vendor.name)),
);
check(
  "payable closing reconciles: opening 5000 + bill pending 2500 = 7500",
  payable[0].closing === 750000,
  `${payable[0].closing}`,
);

const payableVendorsFixture = [
  { id: "p1", name: "Small Supplier", company_name: null, phone: null, opening_balance: 0, is_active: true },
  { id: "p2", name: "Big Supplier", company_name: "Big Co", phone: "03009999999", opening_balance: 200000, is_active: true },
  { id: "p3", name: "Paid Supplier", company_name: null, phone: null, opening_balance: 100000, is_active: true },
];
const payableTotals = new Map([
  ["p1", { cost: 100000, paid: 40000, records: 1 }],
  ["p2", { cost: 900000, paid: 100000, records: 3 }],
  ["p3", { cost: 50000, paid: 50000, records: 1 }],
]);
const pRows = buildPayableExportRows(payableVendorsFixture, payableTotals);
check(
  "payable headers are the payable-list columns",
  eq(pRows[0], [...PAYABLE_EXCEL_HEADERS]),
  JSON.stringify(pRows[0]),
);
check(
  "payable is largest closing first (10000, then opening-only 1000, then 600)",
  pRows[1][0] === "Big Supplier" && pRows[2][0] === "Paid Supplier" && pRows[3][0] === "Small Supplier",
  JSON.stringify(pRows.map((r) => r[0])),
);
check(
  "payable row shows rupees (2000 opening + 9000 purchases − 1000 paid = 10000 payable)",
  eq(pRows[1], ["Big Supplier", "Big Co", "03009999999", 2000, 9000, 1000, 10000, 3]),
  JSON.stringify(pRows[1]),
);
check(
  "payable keeps a vendor whose bills are paid but opening balance remains (1000)",
  eq(pRows[2], ["Paid Supplier", "", "", 1000, 500, 500, 1000, 1]),
  JSON.stringify(pRows[2]),
);
check(
  "payable Total row sums the shown rows",
  eq(pRows[4], ["Total", "", "", 3000, 10500, 1900, 11600, 5]),
  JSON.stringify(pRows[4]),
);
check(
  "payable empty list returns headers only",
  eq(buildPayableExportRows([], new Map()), [[...PAYABLE_EXCEL_HEADERS]]),
);
check(
  "payable workbook has the Payable sheet",
  buildPayableExportWorkbook(payableVendorsFixture, payableTotals).SheetNames.includes(
    PAYABLE_EXCEL_SHEET_NAME,
  ),
);

// ---- Stock sheet ----

const products = [
  { id: "pr1", code: "B2", name: "Beta Item", unit: "pcs", opening_stock: 0, low_stock_level: 10, is_active: true },
  { id: "pr2", code: "A1", name: "Alpha Item", unit: "kg", opening_stock: 50, low_stock_level: null, is_active: true },
  { id: "pr3", code: "C3", name: "Old Item", unit: "pcs", opening_stock: 5, low_stock_level: null, is_active: false },
];
const stockMap = new Map([["pr1", 8], ["pr2", 120], ["pr3", 5]]);

const sheetLines = stockSheetRows(products, stockMap);
check(
  "stock sheet lists active products only, sorted by name",
  eq(sheetLines.map((r) => r.product.name), ["Alpha Item", "Beta Item"]),
  JSON.stringify(sheetLines.map((r) => r.product.name)),
);
check(
  "stock sheet flags low stock at or below the level (8 <= 10)",
  sheetLines[1].low === true && sheetLines[0].low === false,
);

const sRows = buildStockSheetRows(products, stockMap, "Capri Traders", "04 Dec 2026");
check(
  "stock sheet starts with business name, title and date",
  eq(sRows[0], ["Capri Traders"]) && eq(sRows[1], ["Stock Sheet"]) && eq(sRows[2], ["Date: 04 Dec 2026"]),
  JSON.stringify(sRows.slice(0, 3)),
);
check(
  "stock sheet headers follow the title block",
  eq(sRows[4], [...STOCK_SHEET_HEADERS]),
  JSON.stringify(sRows[4]),
);
check(
  "stock sheet rows carry serial, qty and status",
  eq(sRows[5], [1, "Alpha Item", "A1", "kg", 120, "OK"]) &&
    eq(sRows[6], [2, "Beta Item", "B2", "pcs", 8, "Low stock"]),
  JSON.stringify(sRows.slice(5, 7)),
);
check(
  "stock sheet Total row sums the quantities (120 + 8)",
  eq(sRows[7], ["", "Total", "", "", 128, ""]),
  JSON.stringify(sRows[7]),
);
check(
  "stock sheet with no products has title and headers only",
  buildStockSheetRows([], new Map(), "Capri Traders", "04 Dec 2026").length === 5,
);
check(
  "stock sheet workbook has the Stock Sheet sheet",
  buildStockSheetWorkbook(products, stockMap, "Capri Traders", "04 Dec 2026").SheetNames.includes(
    STOCK_SHEET_NAME,
  ),
);

const sBytes = XLSX.write(
  buildStockSheetWorkbook(products, stockMap, "Capri Traders", "04 Dec 2026"),
  { type: "buffer", bookType: "xlsx" },
);
const sParsed = XLSX.read(sBytes, { type: "buffer" });
const sSheetRows = XLSX.utils.sheet_to_json(sParsed.Sheets[STOCK_SHEET_NAME], {
  header: 1,
});
check(
  "stock sheet workbook round-trips through real xlsx bytes",
  eq(sSheetRows[5], sRows[5]) && eq(sSheetRows[7], sRows[7]),
  JSON.stringify(sSheetRows[7]),
);

if (failures > 0) {
  console.log(`LIST-EXPORTS: ${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nLIST-EXPORTS: all checks passed.");
