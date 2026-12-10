// Daily page (roz ka hisab) end-to-end scenario (voice-note order
// 2026-12-10). Drives the app in Chromium and asserts the money:
//   bank 1,000,000 -> ghar 5,000 -> advance 20,000 -> vendor
//   payment 50,000 (payable 80,000 -> 30,000) -> receivable
//   30,000 (party 50,000 -> 20,000) -> closing 955,000.
// Then: P&L carries the home expense but NOT the advance; delete
// reverses the vendor payment; edit re-posts. Screenshots at
// 360 / 768 / 1440 widths into tests/screenshots/daily/.
// Run:  node tests/daily-e2e.mjs   (server on :3100 first)

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const TEST_EMAIL = process.env.CAPRI_TEST_EMAIL;
const TEST_PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error("Set CAPRI_TEST_EMAIL and CAPRI_TEST_PASSWORD to run this test.");
  process.exit(1);
}
const DIR = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(DIR, "screenshots", "daily");
fs.mkdirSync(SHOTS, { recursive: true });

let step = 0;
const results = [];
function check(name, ok, detail = "") {
  step += 1;
  results.push({ step, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${step}] ${name}${detail ? " — " + detail : ""}`);
  if (!ok) process.exitCode = 1;
}
async function bodyText(page) {
  return (await page.textContent("body")) ?? "";
}
function expectText(body, needle, name) {
  check(name, body.includes(needle), `looked for "${needle}"`);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR:", String(e)));
page.on("dialog", (d) => d.accept());

async function addEntry({ type, amount, fill }) {
  await page.click('button:has-text("+ Entry Add Karo")');
  await page.waitForSelector('[role="dialog"] select[name="entry_type"]');
  await page.selectOption('[role="dialog"] select[name="entry_type"]', type);
  await page.fill('[role="dialog"] input[name="amount"]', String(amount));
  if (fill) await fill();
  await page.click('[role="dialog"] button:has-text("Entry Save Karo")');
  await page.waitForSelector('[role="dialog"]', { state: "detached", timeout: 15000 });
  await page.waitForLoadState("networkidle");
}

try {
  // --- Login ---
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });
  check("Login lands on dashboard", page.url() === BASE + "/");

  // --- Daily page opens, nav has Daily ---
  await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
  let body = await bodyText(page);
  expectText(body, "Daily — Roz ka Hisab", "Daily page title");
  expectText(body, "Bank / Cash", "Bank card present");

  // --- Set bank balance 1,000,000 ---
  await page.click('button:has-text("Bank Balance Set Karo")');
  await page.waitForSelector('[role="dialog"] input[name="opening_balance"]');
  await page.fill('[role="dialog"] input[name="opening_balance"]', "1000000");
  await page.click('[role="dialog"] button:has-text("Balance Set Karo")');
  await page.waitForSelector('[role="dialog"]', { state: "detached", timeout: 15000 });
  await page.waitForLoadState("networkidle");
  body = await bodyText(page);
  expectText(body, "Rs. 1,000,000", "Opening balance 1,000,000 shown");

  // --- Ghar kharcha 5,000 ---
  await addEntry({ type: "home_expense", amount: 5000 });
  body = await bodyText(page);
  expectText(body, "Rs. 995,000", "After ghar kharcha closing 995,000");

  // --- Employee advance 20,000 (Bilal) ---
  await addEntry({
    type: "employee_advance",
    amount: 20000,
    fill: async () => page.fill('[role="dialog"] input[name="employee_name"]', "Bilal"),
  });
  body = await bodyText(page);
  expectText(body, "Rs. 975,000", "After advance closing 975,000");
  expectText(body, "Advance Baqi", "Employee advance summary shown");

  // --- Vendor payment 50,000 with quick-add vendor (opening 80,000) ---
  await addEntry({
    type: "vendor_payment",
    amount: 50000,
    fill: async () => {
      await page.fill('[role="dialog"] input[name="new_vendor_name"]', "Ahmed Supplier");
      await page.fill('[role="dialog"] input[name="new_vendor_opening"]', "80000");
    },
  });
  body = await bodyText(page);
  expectText(body, "Rs. 925,000", "After vendor payment closing 925,000");

  // --- Receivable 30,000 with quick-add party (opening 50,000) ---
  await addEntry({
    type: "receivable_received",
    amount: 30000,
    fill: async () => {
      await page.fill('[role="dialog"] input[name="new_party_name"]', "Ali Traders");
      await page.fill('[role="dialog"] input[name="new_party_opening"]', "50000");
    },
  });
  body = await bodyText(page);
  expectText(body, "Rs. 955,000", "Final closing 955,000");
  expectText(body, "Rs. 30,000", "Day received total 30,000");
  expectText(body, "Rs. 75,000", "Day paid total 75,000");

  // --- Vendor payable reduced 80,000 -> 30,000 ---
  await page.goto(BASE + "/vendors", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Ahmed Supplier", "Vendor quick-added from Daily page");
  expectText(body, "Rs. 30,000", "Vendor payable now 30,000");

  // --- Party balance reduced 50,000 -> 20,000 ---
  await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Ali Traders", "Party quick-added from Daily page");
  expectText(body, "Rs. 20,000", "Party balance now 20,000");

  // --- P&L: home expense counts, advance does not ---
  await page.goto(BASE + "/reports/profit-loss", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Rs. 5,000", "P&L expenses include ghar kharcha 5,000");
  check("P&L does not count the 20,000 advance as expense", !body.includes("Rs. 25,000"));

  // --- Expenses page shows the auto-created category ---
  await page.goto(BASE + "/expenses", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Home (Ghar)", "Home (Ghar) category auto-created");

  // --- Delete the vendor entry: payable + bank restored ---
  await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
  const vendorRow = page.locator("tr", { hasText: "Ahmed Supplier" }).first();
  await vendorRow.locator('button:has-text("Delete")').click();
  await page.waitForURL(/\/daily\?.*msg=/, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
  body = await bodyText(page);
  expectText(body, "Rs. 1,005,000", "After delete closing back to 1,005,000");
  await page.goto(BASE + "/vendors", { waitUntil: "networkidle" });
  body = await bodyText(page);
  expectText(body, "Rs. 80,000", "Vendor payable restored to 80,000 after delete");

  // --- Edit ghar kharcha 5,000 -> 6,000 ---
  await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
  const homeRow = page.locator("tr", { hasText: "Ghar Kharcha" }).first();
  await homeRow.locator('button:has-text("Edit")').click();
  await page.waitForSelector('[role="dialog"] input[name="amount"]');
  await page.fill('[role="dialog"] input[name="amount"]', "6000");
  await page.click('[role="dialog"] button:has-text("Changes Save Karo")');
  await page.waitForSelector('[role="dialog"]', { state: "detached", timeout: 15000 });
  await page.waitForLoadState("networkidle");
  body = await bodyText(page);
  expectText(body, "Rs. 1,004,000", "After edit closing 1,004,000");

  // --- Responsive screenshots ---
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    check(`No horizontal overflow at ${width}px`, overflow <= 0, `overflow ${overflow}px`);
    await page.screenshot({ path: path.join(SHOTS, `daily-${width}.png`), fullPage: true });
  }
  // Add-entry modal screenshot at phone width.
  await page.setViewportSize({ width: 360, height: 900 });
  await page.click('button:has-text("+ Entry Add Karo")');
  await page.waitForSelector('[role="dialog"]');
  await page.screenshot({ path: path.join(SHOTS, "daily-add-entry-360.png") });
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
if (failed > 0) process.exit(1);
