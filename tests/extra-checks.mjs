// Phase 5 — extra §9 probes (run AFTER restoring the §4.1 backup).
//  E1 editing a product never rewrites a saved invoice or its P&L
//     (products carry no rates any more; the bill's purchase value
//     and sale rate live on the bill line itself)
//  E2 Daily Sales filters by date range (URL params) and shows totals
//  E3 Expenses filter by category, and the daily summary groups by category
//  E4 all six reports + every main route return 200 while logged in
// Exits non-zero on any failure. Imports nothing from the app except over HTTP.

import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";

// Test login comes from env, never hardcoded (Supabase Auth owner account).
const TEST_EMAIL = process.env.CAPRI_TEST_EMAIL;
const TEST_PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error("Set CAPRI_TEST_EMAIL and CAPRI_TEST_PASSWORD to run this test.");
  process.exit(1);
}
const state = JSON.parse(fs.readFileSync("/tmp/capri-phase5/replay-state.json", "utf8"));
const today = new Date().toISOString().slice(0, 10);

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}
async function bodyText(page) {
  return (await page.textContent("body")) ?? "";
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
try {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });

  // --- E1: edit Item A's low-stock level; the saved bill and P&L
  // must not move (the bill's rates live on the bill line, not the
  // product — nothing about the product can rewrite them). ---
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  // Product edit lives in a modal now: open it from the product's row.
  await page.locator("li", { hasText: "Item A" }).getByRole("button", { name: "Edit" }).click();
  const editForm = page.getByRole("dialog").locator("form");
  await editForm.locator('input[name="low_stock_level"]').fill("5");
  await editForm.getByRole("button", { name: "Save Changes" }).click();
  await page.waitForTimeout(1200);
  let body = await bodyText(page);
  const savedLevel = await page.evaluate(async () => {
    const res = await fetch("/api/backup");
    const bak = await res.json();
    return bak.data.products.find((p) => p.name === "Item A")?.low_stock_level;
  });
  check("E1 — product edit saves (low stock level is now 5)", savedLevel === 5, `level: ${savedLevel}`);
  check("E1 — /stock now shows the Low stock badge (qty 0 ≤ 5)", body.includes("Low stock"));
  await page.goto(BASE + `/sales/${state.invoiceId}`, { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("E1 — saved bill still shows sale rate Rs. 150", body.includes("Rs. 150"));
  check("E1 — saved bill still shows purchase value Rs. 120", body.includes("Rs. 120"));
  check("E1 — saved bill still shows line cost Rs. 12,000", body.includes("Rs. 12,000"));
  check("E1 — saved bill total is still Rs. 15,000", body.includes("Rs. 15,000"));
  await page.goto(BASE + "/reports/profit-loss", { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("E1 — P&L COGS is still Rs. 12,000 after the product edit", body.includes("Rs. 12,000"));
  check("E1 — P&L net is still Rs. 2,000", body.includes("Rs. 2,000"));

  // --- E2: Daily Sales date filter ---
  await page.goto(BASE + `/reports/daily-sales?from=${today}&to=${today}`, { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("E2 — daily sales (today) lists INV-0001", body.includes("INV-0001"));
  check("E2 — daily sales totals show Rs. 15,000 / Rs. 10,000 / Rs. 25,000", body.includes("Rs. 15,000") && body.includes("Rs. 10,000") && body.includes("Rs. 25,000"));
  check("E2 — remaining-total note is shown (incl. previous balance)", body.includes("incl. previous balance"));
  await page.goto(BASE + "/reports/daily-sales?from=2000-01-01&to=2000-01-31", { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("E2 — empty range shows 'No bills in this date range'", body.includes("No bills in this date range"));

  // --- E3: Expenses category filter + daily summary ---
  const transportId = await page.evaluate(async () => {
    const res = await fetch("/api/backup");
    const bak = await res.json();
    return bak.data.expense_categories.find((c) => c.name === "Transport")?.id;
  });
  await page.goto(BASE + `/expenses?category=${transportId}`, { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("E3 — expenses filtered to Transport show the Rs. 1,000 entry", body.includes("Rs. 1,000"));
  check("E3 — daily summary groups the Rs. 1,000 under Transport", body.includes("Transport") && body.includes("Rs. 1,000"));

  // --- E4: every route + report returns 200; the two removed form
  // pages redirect to the pages that now host their modals ---
  for (const route of ["/", "/stock", "/sales", `/sales/${state.invoiceId}`, "/parties", `/parties/${state.partyId}`, "/expenses", "/reports", "/reports/daily-sales", "/reports/stock", "/reports/outstanding", "/reports/payments", "/reports/expenses", "/reports/profit-loss", "/settings"]) {
    const res = await page.request.get(BASE + route);
    check(`E4 — GET ${route} is 200`, res.status() === 200, `status ${res.status()}`);
  }
  for (const [route, target] of [["/sales/new", "/sales"], ["/payments/new", "/parties"]]) {
    const res = await page.request.get(BASE + route, { maxRedirects: 0 });
    check(
      `E4 — GET ${route} redirects to ${target}`,
      res.status() === 307 && res.headers()["location"] === target,
      `status ${res.status()}, location ${res.headers()["location"] ?? ""}`,
    );
  }
} catch (e) {
  console.log("ERROR:", e?.message ?? e);
  failures += 1;
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nEXTRAS: all checks passed." : `\nEXTRAS: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
