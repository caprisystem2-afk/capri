// Pure-node fixtures for the Daily page (roz ka hisab) math.
// No browser, no database: imports lib/daily-math.ts directly and
// checks the numbers the voice-note order pins down:
//   bank 1,000,000 -> ghar 5,000 -> advance 20,000 -> vendor
//   50,000 -> receivable 30,000 -> closing 955,000
// plus opening carry-forward, external cash movements counted
// once, running balances, and the employee advance summary.
// Exits non-zero on any failure.
// Run:  node --import ./tests/ts-register.mjs tests/daily-math.mjs

import {
  allCashMovements,
  bankOpeningForDay,
  buildDailyRows,
  dailyEntryEffect,
  dayTotals,
  employeeAdvanceSummary,
} from "../lib/daily-math.ts";

let step = 0;
const results = [];
function check(name, ok, detail = "") {
  step += 1;
  results.push({ step, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${step}] ${name}${detail ? " — " + detail : ""}`);
  if (!ok) process.exitCode = 1;
}
function eq(name, got, want) {
  check(name, got === want, `got ${got}, want ${want}`);
}

const R = (rupees) => rupees * 100; // rupees -> paisa
const DAY = "2026-12-10";
const NEXT = "2026-12-11";

let seq = 0;
function entry(entry_type, rupees, extra = {}) {
  seq += 1;
  return {
    id: `e${seq}`,
    date: DAY,
    entry_type,
    amount: R(rupees),
    party_id: null,
    vendor_id: null,
    employee_name: null,
    category_id: null,
    note: "",
    linked_table: null,
    linked_id: null,
    created_at: `${DAY}T10:${String(seq).padStart(2, "0")}:00Z`,
    ...extra,
  };
}

// The voice-note scenario, with the ledger rows the entries post.
const entries = [
  entry("home_expense", 5000, { linked_table: "expenses", linked_id: "x1" }),
  entry("employee_advance", 20000, { employee_name: "Bilal" }),
  entry("vendor_payment", 50000, { vendor_id: "v1", linked_table: "vendor_payments", linked_id: "vp1" }),
  entry("receivable_received", 30000, { party_id: "p1", linked_table: "payments", linked_id: "pay1" }),
];
const payments = [
  { id: "pay1", date: DAY, party_id: "p1", invoice_id: null, amount: R(30000), remarks: "", created_at: `${DAY}T10:04:00Z` },
];
const expenses = [
  { id: "x1", date: DAY, category_id: "c1", amount: R(5000), description: "", created_at: `${DAY}T10:01:00Z` },
];
const vendorPayments = [
  { id: "vp1", invoice_id: null, vendor_id: "v1", amount: R(50000), payment_date: DAY, method: null, reference: null, note: null, status: "active", void_reason: null, voided_at: null, created_at: `${DAY}T10:03:00Z` },
];
const bankRows = [
  { id: "b1", date: DAY, opening_balance: R(1000000), created_at: `${DAY}T09:00:00Z` },
];

// --- Directions -------------------------------------------------
eq("home expense is money out", dailyEntryEffect(entries[0]), -R(5000));
eq("receivable is money in", dailyEntryEffect(entries[3]), R(30000));

// --- Movements: linked ledger rows counted once -----------------
const movements = allCashMovements(entries, payments, expenses, vendorPayments);
eq("4 movements (linked rows not double-counted)", movements.length, 4);
const totals = dayTotals(movements, DAY);
eq("day in = 30,000", totals.totalIn, R(30000));
eq("day out = 75,000", totals.totalOut, R(75000));
eq("day net = -45,000", totals.net, -R(45000));

// --- Bank opening / closing --------------------------------------
eq("opening = set 1,000,000", bankOpeningForDay(bankRows, movements, DAY), R(1000000));
const closing = bankOpeningForDay(bankRows, movements, DAY) + totals.net;
eq("closing = 955,000", closing, R(955000));
eq(
  "next day opening carries closing forward",
  bankOpeningForDay(bankRows, movements, NEXT),
  R(955000),
);
eq(
  "no set opening anywhere: book starts at 0",
  bankOpeningForDay([], movements, NEXT),
  -R(45000),
);

// --- External cash movements (other pages) count too ------------
const paymentsWithExternal = [
  ...payments,
  { id: "pay2", date: DAY, party_id: "p1", invoice_id: "inv1", amount: R(10000), remarks: "", created_at: `${DAY}T11:00:00Z` },
];
const expensesWithExternal = [
  ...expenses,
  { id: "x2", date: DAY, category_id: "c2", amount: R(2000), description: "petrol", created_at: `${DAY}T11:05:00Z` },
];
const vendorPaymentsWithVoided = [
  ...vendorPayments,
  { id: "vp2", invoice_id: "inv1", vendor_id: "v1", amount: R(7000), payment_date: DAY, method: null, reference: null, note: null, status: "voided", void_reason: "test", voided_at: `${DAY}T12:00:00Z`, created_at: `${DAY}T11:10:00Z` },
];
const movements2 = allCashMovements(
  entries,
  paymentsWithExternal,
  expensesWithExternal,
  vendorPaymentsWithVoided,
);
const totals2 = dayTotals(movements2, DAY);
eq("external bill payment adds to in", totals2.totalIn, R(40000));
eq("external expense adds to out; voided vendor payment ignored", totals2.totalOut, R(77000));

// --- Rows: running balance + read-only external rows ------------
const rows = buildDailyRows(DAY, R(1000000), entries, paymentsWithExternal, expensesWithExternal, vendorPaymentsWithVoided, {
  partyName: new Map([["p1", "Ali Traders"]]),
  vendorName: new Map([["v1", "Ahmed Supplier"]]),
  categoryName: new Map([["c1", "Home (Ghar)"], ["c2", "Transport"]]),
  invoiceNo: new Map([["inv1", "INV-0001"]]),
});
eq("6 rows (4 daily + 2 external)", rows.length, 6);
eq("balance after ghar kharcha = 995,000", rows[0].balance, R(995000));
eq("balance after advance = 975,000", rows[1].balance, R(975000));
eq("balance after vendor payment = 925,000", rows[2].balance, R(925000));
eq("balance after receivable = 955,000", rows[3].balance, R(955000));
eq("external bill payment row is read-only", rows[4].entry, null);
check("external row names its source", rows[4].source !== null, rows[4].source ?? "");
eq("final balance = 963,000", rows[5].balance, R(963000));

// --- Employee advance summary ------------------------------------
const withSalary = [
  ...entries,
  entry("employee_payment", 30000, { employee_name: "Bilal", linked_table: "expenses", linked_id: "x3" }),
  entry("employee_advance", 8000, { employee_name: "Usman" }),
];
const summary = employeeAdvanceSummary(withSalary);
const bilal = summary.find((s) => s.name === "Bilal");
eq("Bilal advance given = 20,000", bilal.advance, R(20000));
eq("Bilal salary given = 30,000", bilal.payment, R(30000));
eq("Bilal advance baqi = 0 (salary settles advance first)", bilal.balance, 0);
const usman = summary.find((s) => s.name === "Usman");
eq("Usman advance baqi = 8,000", usman.balance, R(8000));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
if (failed > 0) process.exit(1);
