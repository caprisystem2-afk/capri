// Pure-node arithmetic fixtures for the Capri video changes.
// No browser, no database, no credentials: imports the app's own
// lib modules (Node 24 strips their types directly) and checks the
// numbers the guide and the brief pin down.
//  1. Bill line cost / profit: buy 120 / sell 150 × 100 (§4.1 figures)
//  2. Vendor pending / pay / void math, incl. the exact overpayment
//     message, voided payments excluded, pending clamped at 0;
//     opening/closing balance + ledger; standalone (no-bill)
//     payments paying down old dues
//  3. P&L with vendor payments counted as expense
//  4. Chatbot no longer reports a stock value (EN + Roman Urdu)
//  5. Excel: new 6-column export, legacy 8-column import accepted
//     with the rate columns ignored
// Exits non-zero on any failure.
// Run:  node --import ./tests/ts-register.mjs tests/vendor-math.mjs
// (the register hook resolves the lib files' extensionless imports)

import XLSX from "xlsx";
import {
  billVendorCost,
  buildVendorLedger,
  standaloneOverpaymentMessage,
  sumActiveVendorPayments,
  sumBillVendorPayments,
  vendorClosingBalance,
  vendorPending,
  vendorPendingForBill,
  vendorTotals,
  overpaymentMessage,
} from "../lib/vendor-math.ts";
import { answerQuestion } from "../lib/chatbot.ts";
import { formatRs } from "../lib/money.ts";
import {
  STOCK_EXCEL_HEADERS,
  LEGACY_STOCK_EXCEL_HEADERS,
  buildExportRows,
  parseImportWorkbook,
  validateImportRow,
} from "../lib/stock-excel.ts";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}

// ---- 1. Bill line cost / profit (buy 120 / sell 150 × 100) ----
// Money is integer paisa: Rs. 120 = 12000, Rs. 150 = 15000.
const line = { qty: 100, purchase_rate_at_sale: 12000 };
const lineCost = billVendorCost([line]);
check("bill line cost is Rs. 12,000 (100 × 120)", lineCost === 1200000, formatRs(lineCost));
const lineTotal = line.qty * 15000;
check("bill line total is Rs. 15,000 (100 × 150)", lineTotal === 1500000, formatRs(lineTotal));
check("bill line profit is Rs. 3,000 (15,000 − 12,000)", lineTotal - lineCost === 300000, formatRs(lineTotal - lineCost));
// §4.1 P&L from the same figures: sales 15,000 − COGS 12,000 = 3,000
// gross; minus Rs. 1,000 expenses = Rs. 2,000 net.
const cogs = lineCost;
check("§4.1 gross is Rs. 3,000", 1500000 - cogs === 300000);
check("§4.1 net is Rs. 2,000", 1500000 - cogs - 100000 === 200000);

// ---- 2. Vendor pending / pay / void ----
// Bill cost Rs. 12,000 (buy 120 × 100); paid Rs. 10,000 active.
const billCost = billVendorCost([{ qty: 100, purchase_rate_at_sale: 12000 }]);
check("vendor bill cost is Rs. 12,000", billCost === 1200000, formatRs(billCost));
const payments = [
  { amount: 1000000, status: "active" },
  { amount: 500000, status: "voided" },
];
check("active vendor payments sum to Rs. 10,000 (voided excluded)", sumActiveVendorPayments(payments) === 1000000);
check("vendor pending is Rs. 2,000 (12,000 − 10,000)", vendorPendingForBill(billCost, payments) === 200000, formatRs(vendorPendingForBill(billCost, payments)));
check(
  "vendor pending is 0 when fully paid",
  vendorPendingForBill(billCost, [{ amount: 1200000, status: "active" }]) === 0,
);
check(
  "vendor pending never goes negative",
  vendorPendingForBill(billCost, [{ amount: 2000000, status: "active" }]) === 0,
);
check(
  "overpayment message is exact",
  overpaymentMessage(300000, 200000) ===
    "Vendor payment of Rs. 3,000 is more than the remaining vendor balance of Rs. 2,000. Overpayments are blocked.",
  overpaymentMessage(300000, 200000),
);

// ---- 2b. Vendor opening / closing balance + ledger ----
// Client scenario: opening Rs. 5,000, purchases Rs. 190,000,
// paid Rs. 50,000 → closing payable Rs. 145,000.
const scenarioTotals = { cost: 19000000, paid: 5000000, records: 1 };
check(
  "closing payable is Rs. 145,000 (5,000 opening + 190,000 purchases − 50,000 paid)",
  vendorClosingBalance(500000, scenarioTotals) === 14500000,
  formatRs(vendorClosingBalance(500000, scenarioTotals)),
);
check(
  "closing reconciles with bill pending (opening 5,000 + pending 140,000)",
  vendorClosingBalance(500000, scenarioTotals) ===
    500000 + vendorPending(scenarioTotals),
);
check(
  "closing with zero opening is the bill pending (Rs. 140,000)",
  vendorClosingBalance(0, scenarioTotals) === 14000000,
  formatRs(vendorClosingBalance(0, scenarioTotals)),
);
check(
  "closing equals the opening balance when bills are fully paid by bill payments",
  vendorClosingBalance(500000, { cost: 19000000, paid: 19000000, records: 1 }) === 500000,
);
check(
  "closing is 0 for a fresh vendor with no opening and no bills",
  vendorClosingBalance(0, { cost: 0, paid: 0, records: 0 }) === 0,
);

const ledger = buildVendorLedger(
  500000,
  "2026-12-01",
  [
    { date: "2026-12-03", created_at: "2026-12-03T10:00:00Z", invoice_no: "INV-0007", cost: 19000000 },
  ],
  [
    { payment_date: "2026-12-04", created_at: "2026-12-04T10:00:00Z", amount: 5000000, status: "active", invoice_no: "INV-0007" },
    { payment_date: "2026-12-04", created_at: "2026-12-04T11:00:00Z", amount: 999900, status: "voided", invoice_no: "INV-0007" },
  ],
);
check(
  "ledger opens with the opening balance (Rs. 5,000)",
  ledger[0].description === "Opening Balance" && ledger[0].balance === 500000,
  JSON.stringify(ledger[0]),
);
check(
  "ledger bill row raises the balance to Rs. 195,000",
  ledger[1].description === "Bill #INV-0007" && ledger[1].balance === 19500000,
  JSON.stringify(ledger[1]),
);
check(
  "ledger payment row drops the balance to the closing Rs. 145,000 (voided payment excluded)",
  ledger.length === 3 &&
    ledger[2].description === "Payment — Bill #INV-0007" &&
    ledger[2].balance === 14500000,
  JSON.stringify(ledger[2]),
);
check(
  "ledger final balance equals the closing balance formula",
  ledger[ledger.length - 1].balance ===
    vendorClosingBalance(500000, scenarioTotals),
);

// ---- 2c. Standalone vendor payments (no bill — old dues) ----
// Same client scenario, then a standalone payment of Rs. 45,000
// against the balance: paid becomes 95,000, closing Rs. 100,000.
const standaloneTotals = { cost: 19000000, paid: 9500000, records: 1 };
check(
  "closing after a Rs. 45,000 standalone payment is Rs. 100,000 (145,000 − 45,000)",
  vendorClosingBalance(500000, standaloneTotals) === 10000000,
  formatRs(vendorClosingBalance(500000, standaloneTotals)),
);
check(
  "standalone payment can pay the opening balance down to 0 (paid 195,000 = 5,000 opening + 190,000 purchases)",
  vendorClosingBalance(500000, { cost: 19000000, paid: 19500000, records: 1 }) === 0,
);
check(
  "closing never goes negative (paid 200,000 against 195,000 owed)",
  vendorClosingBalance(500000, { cost: 19000000, paid: 20000000, records: 1 }) === 0,
);
check(
  "standalone overpayment message is exact",
  standaloneOverpaymentMessage(10000100, 10000000) ===
    "Vendor payment of Rs. 100,001 is more than the closing balance (payable) of Rs. 100,000. Overpayments are blocked.",
  standaloneOverpaymentMessage(10000100, 10000000),
);
// vendorTotals counts a standalone payment in Paid, like a bill payment.
const totalsWithStandalone = vendorTotals(
  [{ id: "inv-7", vendor_id: "vendor-a" }],
  [{ invoice_id: "inv-7", qty: 100, purchase_rate_at_sale: 190000 }],
  [
    { vendor_id: "vendor-a", amount: 5000000, status: "active" },
    { vendor_id: "vendor-a", amount: 4500000, status: "active" },
  ],
);
check(
  "vendorTotals Paid includes the standalone payment (50,000 + 45,000 = 95,000)",
  totalsWithStandalone.get("vendor-a")?.paid === 9500000 &&
    totalsWithStandalone.get("vendor-a")?.cost === 19000000,
  JSON.stringify(totalsWithStandalone.get("vendor-a")),
);
// Ledger: the standalone payment is a plain Payment row that drops
// the running balance to the closing Rs. 100,000.
const ledgerStandalone = buildVendorLedger(
  500000,
  "2026-12-01",
  [
    { date: "2026-12-03", created_at: "2026-12-03T10:00:00Z", invoice_no: "INV-0007", cost: 19000000 },
  ],
  [
    { payment_date: "2026-12-04", created_at: "2026-12-04T10:00:00Z", amount: 5000000, status: "active", invoice_no: "INV-0007" },
    { payment_date: "2026-12-05", created_at: "2026-12-05T10:00:00Z", amount: 4500000, status: "active", invoice_no: null },
  ],
);
check(
  "ledger standalone payment row drops the balance to Rs. 100,000",
  ledgerStandalone.length === 4 &&
    ledgerStandalone[3].description === "Payment" &&
    ledgerStandalone[3].payment === 4500000 &&
    ledgerStandalone[3].balance === 10000000,
  JSON.stringify(ledgerStandalone[3]),
);
check(
  "ledger final balance equals the closing formula with the standalone payment",
  ledgerStandalone[ledgerStandalone.length - 1].balance ===
    vendorClosingBalance(500000, standaloneTotals),
);
// Voiding the standalone payment restores the payable: paid back
// to 50,000 → closing Rs. 145,000 again.
check(
  "voiding the standalone payment restores closing to Rs. 145,000",
  vendorClosingBalance(500000, { cost: 19000000, paid: 5000000, records: 1 }) === 14500000,
);

// ---- 3. P&L with vendor payments counted as expense ----
// §4.1 figures + a Rs. 500 vendor payment: expenses 1,000 + 500 =
// 1,500; net = 15,000 − 12,000 − 1,500 = 1,500.
const vendorPayments = 50000;
const expenses = 100000 + sumActiveVendorPayments([{ amount: vendorPayments, status: "active" }]);
check("P&L expenses include vendor payments (Rs. 1,500)", expenses === 150000, formatRs(expenses));
check("P&L net with vendor payments is Rs. 1,500", 1500000 - 1200000 - expenses === 150000);
// A standalone vendor payment is a payable movement only: the P&L
// vendor-payment figure counts bill payments alone, so paying old
// dues never changes expenses or net profit.
const plVendorPayments = sumBillVendorPayments([
  { amount: 50000, status: "active", invoice_id: "inv-7" },
  { amount: 4500000, status: "active", invoice_id: null },
  { amount: 99900, status: "voided", invoice_id: "inv-7" },
]);
check(
  "P&L vendor payments count bill payments only (Rs. 500, standalone Rs. 45,000 excluded)",
  plVendorPayments === 50000,
  formatRs(plVendorPayments),
);
check(
  "P&L expenses unchanged by a standalone payment (still Rs. 1,500)",
  100000 + plVendorPayments === 150000,
);

// ---- 4. Chatbot: stock value is no longer tracked ----
const snapshot = {
  today: "2026-11-28",
  businessName: "My Trading Business",
  stockItems: [{ name: "Item A", code: null, unit: "pcs", qty: 0, low: false }],
  totalStockQty: 0,
  lowStock: [],
  outOfStock: [{ name: "Item A", code: null, unit: "pcs", qty: 0, low: false }],
  parties: [],
  totalPending: 0,
  totalAdvance: 0,
  topDebtors: [],
  salesToday: 0,
  salesTodayCount: 0,
  salesTotal: 0,
  salesTotalCount: 0,
  recentBills: [],
  biggestBill: null,
  paymentsToday: 0,
  paymentsTotal: 0,
  expensesToday: 0,
  expensesTotal: 0,
  expensesByCategory: [],
  profitToday: { sales: 0, cogs: 0, gross: 0, expenses: 0, net: 0 },
  profitMonth: { sales: 0, cogs: 0, gross: 0, expenses: 0, net: 0 },
  profitAllTime: { sales: 0, cogs: 0, gross: 0, expenses: 0, net: 0 },
};
const en = answerQuestion("What is the total stock value?", snapshot);
check(
  "chatbot (EN) says stock value is no longer tracked",
  en.answer.includes("Stock value is no longer tracked"),
  en.answer,
);
check("chatbot (EN) invents no stock-value figure", !en.answer.includes("Rs."), en.answer);
const ur = answerQuestion("Total stock value kitni hai?", snapshot);
check(
  "chatbot (Roman Urdu) says stock value is no longer tracked",
  ur.answer.includes("Stock value ab track nahi hoti"),
  ur.answer,
);
check("chatbot (Roman Urdu) invents no stock-value figure", !ur.answer.includes("Rs."), ur.answer);
const item = answerQuestion("Item A ka stock kitna hai?", snapshot);
check("chatbot product answer reports quantity only", item.answer.includes("0 pcs"), item.answer);
check("chatbot product answer has no rate or value figure", !item.answer.includes("Rs."), item.answer);

// ---- 5. Excel: new export, legacy import ----
const exportRows = buildExportRows(
  [{ id: "p1", code: "A1", name: "Item A", unit: "pcs", opening_stock: 0, low_stock_level: 5 }],
  new Map([["p1", 100]]),
);
check(
  "export headers are the 6 new columns (no rates, no value)",
  JSON.stringify(exportRows[0]) === JSON.stringify([...STOCK_EXCEL_HEADERS]),
  exportRows[0].join(", "),
);
check("export has no Purchase Rate / Sale Rate / Stock Value column", !exportRows[0].some((h) => /rate|value/i.test(String(h))));
check(
  "export row carries name, unit, qty, opening, low level",
  JSON.stringify(exportRows[1]) === JSON.stringify(["A1", "Item A", "pcs", 100, 0, 5]),
  JSON.stringify(exportRows[1]),
);

function workbookBuffer(headers, rows) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, "Products");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}
// Old file: the 8 legacy columns, rates filled in.
const legacy = parseImportWorkbook(
  workbookBuffer(
    [...LEGACY_STOCK_EXCEL_HEADERS],
    [["A1", "Item A", "pcs", 120, 150, 100, 0, 5]],
  ),
);
check("legacy 8-column file parses (no header error)", legacy.headerError === null, legacy.headerError ?? "");
check("legacy row is normalised to 6 columns", legacy.rows[0]?.values.length === 6, JSON.stringify(legacy.rows[0]?.values));
const legacyValid = legacy.rows[0] ? validateImportRow(legacy.rows[0]) : null;
check(
  "legacy row validates with rates ignored (opening 0, low 5)",
  legacyValid && "row" in legacyValid && legacyValid.row.openingStock === 0 && legacyValid.row.lowStockLevel === 5,
  JSON.stringify(legacyValid),
);
// New file: the 6 current columns.
const current = parseImportWorkbook(
  workbookBuffer(
    [...STOCK_EXCEL_HEADERS],
    [["A1", "Item A", "pcs", 100, 0, 5]],
  ),
);
check("current 6-column file parses", current.headerError === null && current.rows.length === 1);
const currentValid = current.rows[0] ? validateImportRow(current.rows[0]) : null;
check(
  "current row validates (Item A, pcs, opening 0, low 5)",
  currentValid && "row" in currentValid && currentValid.row.name === "Item A" && currentValid.row.unit === "pcs",
  JSON.stringify(currentValid),
);

console.log(failures === 0 ? "\nVENDOR-MATH: all checks passed." : `\nVENDOR-MATH: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
