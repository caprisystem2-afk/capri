// Phase 5 — §4.1 worked-scenario replay (Developer Brief v1.0, §4.1).
// Drives the LIVE app in a real Chromium via Playwright and asserts
// EVERY number from the guide. Exits non-zero on any failure.
// Run:  node tests/section-4-1-replay.mjs   (server on :3100 first)
// It imports nothing from the app except over HTTP.

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";

// Test login comes from env, never hardcoded (Supabase Auth owner account).
const TEST_EMAIL = process.env.CAPRI_TEST_EMAIL;
const TEST_PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error("Set CAPRI_TEST_EMAIL and CAPRI_TEST_PASSWORD to run this test.");
  process.exit(1);
}
const DIR = path.dirname(fileURLToPath(import.meta.url));
const STATE_FILE = "/tmp/capri-phase5/replay-state.json";

let step = 0;
const results = [];
function check(name, ok, detail = "") {
  step += 1;
  results.push({ step, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${step}] ${name}${detail ? " — " + detail : ""}`);
  if (!ok) process.exitCode = 1;
}
function expectText(body, needle, name) {
  check(name, body.includes(needle), `looked for "${needle}"`);
}
async function bodyText(page) {
  return (await page.textContent("body")) ?? "";
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR:", String(e)));

try {
  // --- Login as the owner ---
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });
  check("Login as owner lands on dashboard", page.url() === BASE + "/");

  // --- Pre-test backup through the app itself (used for cleanup) ---
  const backup = await page.request.get(BASE + "/api/backup");
  check("Pre-test backup export returns 200", backup.ok(), `status ${backup.status()}`);
  const backupBody = await backup.text();
  const backupPath = path.join(DIR, "backups", `pristine-backup-${new Date().toISOString().slice(0, 10)}.json`);
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(backupPath, backupBody);
  const parsed = JSON.parse(backupBody);
  check(
    "Pre-test backup is the pristine empty state",
    parsed.data.parties.length === 0 &&
      parsed.data.products.length === 0 &&
      parsed.data.invoices.length === 0 &&
      parsed.data.expenses.length === 0,
    `parties=${parsed.data.parties.length} products=${parsed.data.products.length} invoices=${parsed.data.invoices.length}`,
  );

  // --- Step 1: party 'Ali Traders', opening Rs. 20,000 ---
  await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
  // Add Party is a modal now: open it, then fill the form inside the dialog.
  await page.getByRole("button", { name: "+ Add Party" }).first().click();
  const partyForm = page.getByRole("dialog").locator("form");
  await partyForm.locator('input[name="name"]').fill("Ali Traders");
  await partyForm.locator('input[name="opening_balance"]').fill("20000");
  await partyForm.getByRole("button", { name: "Add Party" }).click();
  await page.waitForTimeout(1200);
  let body = await bodyText(page);
  expectText(body, "Ali Traders", "Step 1 — party 'Ali Traders' appears in the list");
  const partyLink = page.locator('a[href^="/parties/"]', { hasText: "Ali Traders" }).first();
  const partyHref = await partyLink.getAttribute("href");
  const partyId = partyHref.split("/").pop();
  check("Step 1 — party detail link exists", !!partyId, partyHref ?? "");
  await page.goto(BASE + partyHref, { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Rs. 20,000", "Step 1 — party balance is Rs. 20,000 (opening)");

  // --- Step 2: product 'Item A', stock-in 100 pcs; bill rates are
  // typed on the bill itself (buy 120 / sell 150), not on the
  // product — products carry no rates any more. ---
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "+ Add Product" }).first().click();
  const addForm = page.getByRole("dialog").locator("form");
  await addForm.locator('input[name="name"]').fill("Item A");
  check("Step 2 — Add Product has no rate fields", (await addForm.locator('input[name="purchase_rate"], input[name="sale_rate"]').count()) === 0);
  await addForm.locator('input[name="opening_stock"]').fill("0");
  await addForm.getByRole("button", { name: "Add Product" }).click();
  await page.waitForTimeout(1200);
  body = await bodyText(page);
  expectText(body, "Item A", "Step 2 — product 'Item A' appears on the Stock page");
  // The edit form (and its hidden id input) lives inside a closed
  // modal, so read the product id from the backup API instead.
  const productId = await page.evaluate(async () => {
    const res = await fetch("/api/backup");
    const bak = await res.json();
    return bak.data.products.find((p) => p.name === "Item A")?.id;
  });
  check("Step 2 — product id found in backup", !!productId, productId ?? "");

  await page.getByRole("button", { name: "Stock In" }).click();
  const stockInForm = page.getByRole("dialog").locator("form");
  await stockInForm.locator('select[name="product_id"]').selectOption(productId);
  await stockInForm.locator('input[name="quantity"]').fill("100");
  await stockInForm.getByRole("button", { name: "Add Stock" }).click();
  await page.waitForTimeout(1200);
  body = await bodyText(page);
  const availRow = page.locator("tr", { hasText: "Item A" }).first();
  const availQty = (await availRow.locator("td").nth(2).textContent()) ?? "";
  check("Step 2 — available stock is 100 after stock-in", availQty.trim() === "100", `qty cell: "${availQty.trim()}"`);
  expectText(body, "Stock In", "Step 2 — Stock History shows a 'Stock In' entry");

  // --- Step 3: bill Item A x 100 @ 150 = Rs. 15,000, paid Rs. 10,000 ---
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  // New Bill is a modal now: open it, then fill the form inside the
  // dialog (the modal is portaled to <body>, not inside <main>).
  await page.getByRole("button", { name: "+ New Bill" }).first().click();
  const billForm = page.getByRole("dialog").locator("form");
  await billForm.locator("select").first().selectOption(partyId);
  await page.waitForTimeout(400);
  body = await bodyText(page);
  expectText(body, "Rs. 20,000", "Step 3 — bill shows previous balance Rs. 20,000");
  const itemsSection = billForm.locator("section").nth(1);
  await itemsSection.locator("select").first().selectOption(productId);
  await page.waitForTimeout(400);
  const numberInputs = itemsSection.locator('input[type="number"]');
  // Row inputs, in order: quantity, purchase value (per unit),
  // sale rate (per unit). Buy 120 / sell 150, as the guide's
  // §4.1 figures assume.
  await numberInputs.nth(0).fill("100");
  await numberInputs.nth(1).fill("120");
  await numberInputs.nth(2).fill("150");
  await page.waitForTimeout(400);
  body = await bodyText(page);
  expectText(body, "Rs. 12,000", "Step 3 — line cost is Rs. 12,000 (100 × 120)");
  expectText(body, "Rs. 3,000", "Step 3 — line profit is Rs. 3,000 (15,000 − 12,000)");
  expectText(body, "Rs. 15,000", "Step 3 — line total / new bill is Rs. 15,000");
  expectText(body, "Rs. 35,000", "Step 3 — total balance is Rs. 35,000 (20,000 + 15,000)");
  await billForm.locator("#paid_amount").fill("10000");
  await page.waitForTimeout(400);
  body = await bodyText(page);
  expectText(body, "Rs. 25,000", "Step 3 — remaining balance is Rs. 25,000 (35,000 − 10,000)");
  await billForm.getByRole("button", { name: "Save & Print" }).click();
  await page.waitForURL(/\/sales\/[0-9a-f-]+$/, { timeout: 15000 });
  // Loading skeleton shows first; wait for the real invoice.
  await page.waitForSelector("text=SALES INVOICE", { timeout: 15000 });
  const invoiceUrl = page.url();
  const invoiceId = invoiceUrl.split("/").pop();
  body = await bodyText(page);
  expectText(body, "INV-0001", "Step 3 — saved bill is INV-0001");
  expectText(body, "Rs. 20,000", "Step 3 — invoice shows Previous Balance Rs. 20,000");
  expectText(body, "Rs. 15,000", "Step 3 — invoice shows New Bill Rs. 15,000");
  expectText(body, "Rs. 35,000", "Step 3 — invoice shows Total Balance Rs. 35,000");
  expectText(body, "Rs. 10,000", "Step 3 — invoice shows Received Payment Rs. 10,000");
  expectText(body, "Rs. 25,000", "Step 3 — invoice shows Remaining Balance Rs. 25,000");
  expectText(body, "Rs. 120", "Step 3 — invoice shows Purchase Value Rs. 120");
  expectText(body, "Rs. 12,000", "Step 3 — invoice shows Line Cost Rs. 12,000");
  expectText(body, "Rs. 3,000", "Step 3 — invoice shows Line Profit Rs. 3,000");

  // --- Step 4: stock is 0 with a 'Sale' history entry ---
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  body = await bodyText(page);
  const availRow2 = page.locator("tr", { hasText: "Item A" }).first();
  const availQty2 = (await availRow2.locator("td").nth(2).textContent()) ?? "";
  check("Step 4 — available stock is 0 after the bill", availQty2.trim() === "0", `qty cell: "${availQty2.trim()}"`);
  expectText(body, "Sale", "Step 4 — Stock History shows a 'Sale' entry");

  // --- Step 5: party ledger ---
  await page.goto(BASE + "/parties/" + partyId, { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Opening Balance", "Step 5 — ledger has the Opening row");
  expectText(body, "Bill #INV-0001", "Step 5 — ledger has the Bill +15,000 row");
  expectText(body, "Payment — Bill #INV-0001", "Step 5 — ledger has the Payment −10,000 row");
  expectText(body, "Rs. 25,000", "Step 5 — ledger running balance ends at Rs. 25,000");
  expectText(body, "Rs. 15,000", "Step 5 — party Total Bills is Rs. 15,000");
  expectText(body, "Rs. 10,000", "Step 5 — party Payments Received is Rs. 10,000");

  // --- Step 6: expense Rs. 1,000 (Transport) -> dashboard expenses 1,000 ---
  await page.goto(BASE + "/expenses", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "+ Add Expense" }).first().click();
  const expForm = page.getByRole("dialog").locator("form");
  await expForm.locator('select[name="category_id"]').selectOption({ label: "Transport" });
  await expForm.locator('input[name="amount"]').fill("1000");
  await expForm.getByRole("button", { name: "Add Expense" }).click();
  await page.waitForTimeout(1200);
  body = await bodyText(page);
  expectText(body, "Rs. 1,000", "Step 6 — expense Rs. 1,000 appears in expense history");
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Rs. 1,000", "Step 6 — dashboard Expenses card is Rs. 1,000");
  expectText(body, "Rs. 15,000", "Step 6 — dashboard Today's Sales is Rs. 15,000");
  expectText(body, "Rs. 25,000", "Step 6 — dashboard Pending Payments is Rs. 25,000");
  expectText(body, "0 items", "Step 6 — dashboard Total Stock is 0 items after the sale");

  // --- Step 7: Profit & Loss for today ---
  await page.goto(BASE + "/reports/profit-loss", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Rs. 15,000", "Step 7 — P&L Total Sales is Rs. 15,000");
  expectText(body, "Rs. 12,000", "Step 7 — P&L COGS is Rs. 12,000 (100 × 120)");
  expectText(body, "Rs. 3,000", "Step 7 — P&L Gross Profit is Rs. 3,000");
  expectText(body, "Rs. 1,000", "Step 7 — P&L Total Expenses is Rs. 1,000");
  expectText(body, "Rs. 2,000", "Step 7 — P&L Net Profit is Rs. 2,000");

  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ partyId, productId, invoiceId, invoiceUrl, backupPath }, null, 2));
  console.log("State saved to", STATE_FILE);
} catch (e) {
  console.log("ERROR:", e?.message ?? e);
  process.exitCode = 1;
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) console.log("FAILED:", failed.map((f) => `[${f.step}] ${f.name}`).join("; "));
process.exit(process.exitCode ?? 0);
