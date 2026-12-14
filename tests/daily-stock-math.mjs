// Pure-node fixtures for the Daily Stock register math
// (client order 2026-12-14). No browser, no database: imports
// lib/daily-stock-math.ts directly and checks the register:
// opening carry-forward (kal ka remaining = aaj ka opening),
// in/out remaining math, sale movements counted, future dates
// excluded, edit/delete reversal arithmetic, date shifting.
// Run:  node --import ./tests/ts-register.mjs tests/daily-stock-math.mjs

import {
  buildRegister,
  dailyStockEntries,
  formatQty,
  shiftDateISO,
} from "../lib/daily-stock-math.ts";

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

const products = [
  { id: "cheeni", name: "Cheeni", unit: "kg", is_active: true },
  { id: "wrapper", name: "Wrapper", unit: "pcs", is_active: true },
  { id: "old", name: "Purana Item", unit: "pcs", is_active: false },
];

let seq = 0;
function mv(product_id, date, qty_in, qty_out, type = "in", ref_type = "daily_stock") {
  seq += 1;
  return {
    id: `m${seq}`,
    date,
    product_id,
    type,
    qty_in,
    qty_out,
    rate: null,
    ref_type,
    ref_id: null,
    remarks: "",
    created_at: `${date}T10:00:00Z`,
  };
}

// Cheeni: opening 100 on 12-13, in 50 + out 30 on 12-14,
// sale out 20 on 12-14 (bill), in 10 on 12-15 (future for 12-14).
const movements = [
  mv("cheeni", "2026-12-13", 100, 0, "opening"),
  mv("cheeni", "2026-12-14", 50, 0),
  mv("cheeni", "2026-12-14", 0, 30, "adjustment"),
  mv("cheeni", "2026-12-14", 0, 20, "sale", "invoice"),
  mv("cheeni", "2026-12-15", 10, 0),
  mv("wrapper", "2026-12-14", 200, 0),
];

const day14 = buildRegister(products, movements, "2026-12-14");
const cheeni14 = day14.find((r) => r.product.id === "cheeni");
eq("12-14 opening = kal ka stock 100", cheeni14.opening, 100);
eq("12-14 stock in 50", cheeni14.stockIn, 50);
eq("12-14 stock out 30 + sale 20 = 50", cheeni14.stockOut, 50);
eq("12-14 remaining 100+50-50 = 100", cheeni14.remaining, 100);

const wrapper14 = day14.find((r) => r.product.id === "wrapper");
eq("wrapper opening 0, in 200, remaining 200", wrapper14.remaining, 200);
check("inactive empty product hidden", !day14.some((r) => r.product.id === "old"));

// Carry-forward: 12-15 opening must equal 12-14 remaining.
const day15 = buildRegister(products, movements, "2026-12-15");
const cheeni15 = day15.find((r) => r.product.id === "cheeni");
eq("carry-forward: 12-15 opening = 12-14 remaining", cheeni15.opening, cheeni14.remaining);
eq("12-15 in 10, remaining 110", cheeni15.remaining, 110);

// Empty day before everything: all zero.
const day12 = buildRegister(products, movements, "2026-12-12");
eq("12-12 cheeni remaining 0", day12.find((r) => r.product.id === "cheeni").remaining, 0);

// Edit reversal: change 12-14 in 50 -> 80, remaining 130.
const edited = movements.map((m) =>
  m.id === "m2" ? { ...m, qty_in: 80 } : m,
);
eq(
  "edit in 50->80: remaining 130",
  buildRegister(products, edited, "2026-12-14").find((r) => r.product.id === "cheeni").remaining,
  130,
);
// Delete reversal: remove the out-30 entry, remaining 130.
const deleted = movements.filter((m) => m.id !== "m3");
eq(
  "delete out 30: remaining 130",
  buildRegister(products, deleted, "2026-12-14").find((r) => r.product.id === "cheeni").remaining,
  130,
);

// Only this page's entries are editable here (sale excluded).
const entries = dailyStockEntries(movements, "2026-12-14");
eq("daily-stock entries on 12-14 = 3 (sale excluded)", entries.length, 3);
check("sale entry not in editable list", entries.every((e) => e.type !== "sale"));

// Date shifting across month/year ends.
eq("shift +1 month end", shiftDateISO("2026-12-31", 1), "2027-01-01");
eq("shift -1 month start", shiftDateISO("2026-12-01", -1), "2026-11-30");
eq("shift +1 plain", shiftDateISO("2026-12-14", 1), "2026-12-15");

eq("formatQty whole", formatQty(100), "100");
eq("formatQty fraction", formatQty(2.5), "2.5");
eq("formatQty thousands", formatQty(15020), "15,020");

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
