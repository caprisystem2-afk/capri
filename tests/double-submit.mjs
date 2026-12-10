// Double-submit proof: triple-clicking Save (and even forcing two
// form submissions) must create exactly ONE entry.
// Run: node tests/double-submit.mjs   (server on :3100 first)

import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const EMAIL = process.env.CAPRI_TEST_EMAIL;
const PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!EMAIL || !PASSWORD) { console.error("Set CAPRI_TEST_EMAIL/PASSWORD"); process.exit(1); }

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 20000 });

  const stamp = Date.now().toString().slice(-6);

  // ---- 1. Expense: triple-click Save ----
  await page.goto(BASE + "/expenses", { waitUntil: "networkidle" });
  const countExpenses = async () =>
    page.locator(`text=DUPTEST-${stamp}`).count();
  await page.click('button:has-text("+ Add Expense")');
  await page.waitForSelector('[role="dialog"]');
  const catVal = await page.locator('[role="dialog"] select[name="category_id"]').evaluate((s) => s.options[1]?.value);
  await page.selectOption('[role="dialog"] select[name="category_id"]', catVal);
  await page.fill('[role="dialog"] input[name="amount"]', "777");
  await page.fill('[role="dialog"] input[name="description"]', `DUPTEST-${stamp}`);
  const saveBtn = page.locator('[role="dialog"] button[type="submit"]').first();
  await saveBtn.click();
  await saveBtn.click({ force: true }).catch(() => {});
  await saveBtn.click({ force: true }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.goto(BASE + "/expenses", { waitUntil: "networkidle" });
  const expCount = await countExpenses();
  check("expense triple-click creates exactly 1 entry", expCount === 2, `found ${expCount} (card+table = 2 per entry)`);

  // ---- 2. Expense: force two raw form submissions (bypasses button) ----
  await page.click('button:has-text("+ Add Expense")');
  await page.waitForSelector('[role="dialog"]');
  await page.selectOption('[role="dialog"] select[name="category_id"]', catVal);
  await page.fill('[role="dialog"] input[name="amount"]', "888");
  await page.fill('[role="dialog"] input[name="description"]', `DUPRAW-${stamp}`);
  await page.evaluate(() => {
    const form = document.querySelector('[role="dialog"] form');
    form.requestSubmit();
    form.requestSubmit();
    form.requestSubmit();
  });
  await page.waitForTimeout(2500);
  await page.goto(BASE + "/expenses", { waitUntil: "networkidle" });
  const rawCount = await page.locator(`text=DUPRAW-${stamp}`).count();
  check("expense forced triple-submit creates exactly 1 entry", rawCount === 2, `found ${rawCount} (card+table = 2 per entry)`);

  // ---- 3. Daily entry: triple-click ----
  await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
  await page.click('button:has-text("+ Entry Add Karo")');
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "555");
  await page.fill('[role="dialog"] input[name="note"]', `DUPDAILY-${stamp}`);
  const dailyBtn = page.locator('[role="dialog"] button[type="submit"]').first();
  await dailyBtn.click();
  await dailyBtn.click({ force: true }).catch(() => {});
  await dailyBtn.click({ force: true }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
  const dailyCount = await page.locator(`text=DUPDAILY-${stamp}`).count();
  check("daily entry triple-click creates exactly 1 entry", dailyCount === 2, `found ${dailyCount} (card+table = 2 per entry)`);

  // ---- 4. New Bill: triple-click Save ----
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  const beforeBills = await page.locator('text=/INV-\\d+/').count();
  await page.click('button:has-text("New Bill")');
  await page.waitForSelector('[role="dialog"]');
  // Selects in the bill form are state-bound (no name attr):
  // order is party, vendor, product.
  const partySelect = page.locator('[role="dialog"] select').nth(0);
  const partyVal = await partySelect.evaluate((s) => s.options[1]?.value);
  await partySelect.selectOption(partyVal);
  const prodSelect = page.locator('[role="dialog"] select').nth(2);
  const prodVal = await prodSelect.evaluate((s) => {
    for (const o of s.options) if (o.value && o.textContent.includes("Profile Product 1")) return o.value;
    for (const o of s.options) if (o.value) return o.value;
    return "";
  });
  await prodSelect.selectOption(prodVal);
  // Item row number inputs: Quantity, Purchase value, Sale rate.
  const nums = page.locator('[role="dialog"] input[type="number"]');
  await nums.nth(0).fill("1");
  await nums.nth(1).fill("80");
  await nums.nth(2).fill("100");
  const billBtn = page.locator('[role="dialog"] button:has-text("Save")').first();
  await billBtn.click();
  await billBtn.click({ force: true }).catch(() => {});
  await billBtn.click({ force: true }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  const afterBills = await page.locator('text=/INV-\\d+/').count();
  check("bill triple-click creates exactly 1 bill", afterBills === beforeBills + 2,
    `before ${beforeBills} after ${afterBills}`);

  // ---- 5. Party payment: triple-click ----
  await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
  await page.click('button:has-text("Receive Payment")');
  await page.waitForSelector('[role="dialog"]');
  const payParty = page.locator('[role="dialog"] select[name="party_id"]');
  const payVal = await payParty.evaluate((s) => s.options[1]?.value);
  await payParty.selectOption(payVal);
  await page.fill('[role="dialog"] input[name="amount"]', "321");
  await page.fill('[role="dialog"] input[name="remarks"]', `DUPPAY-${stamp}`).catch(() => {});
  const payBtn = page.locator('[role="dialog"] button[type="submit"]').first();
  await payBtn.click();
  await payBtn.click({ force: true }).catch(() => {});
  await payBtn.click({ force: true }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.goto(`${BASE}/parties/${payVal}`, { waitUntil: "networkidle" });
  const payCount = await page.locator('text=Rs. 321').count();
  check("party payment triple-click creates exactly 1 payment", payCount === 4,
    `Rs. 321 appears ${payCount} times (ledger + payments list, card+table each = 4 per payment)`);
} finally {
  await browser.close();
}
process.exitCode = failures ? 1 : 0;
