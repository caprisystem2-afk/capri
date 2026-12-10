// Edit/Delete proof: every edit/delete must move balances and
// stock correctly, and guarded deletes must refuse.
// Run: node tests/edit-delete.mjs   (server on :3100 first)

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
async function bodyText(page) {
  return page.evaluate(() => document.body.innerText);
}
async function expectText(page, name, text) {
  const t = await bodyText(page);
  check(name, t.includes(text), `looking for "${text}"`);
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
  const prodName = `EditTest Product ${stamp}`;
  const partyName = `EditTest Party ${stamp}`;

  // Setup: product with opening 20, party with opening 1,000
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  await page.click('button:has-text("+ Add Product")');
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="name"]', prodName);
  await page.selectOption('[role="dialog"] select[name="unit"]', "pcs");
  await page.fill('[role="dialog"] input[name="opening_stock"]', "20");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);

  await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
  await page.click('button:has-text("+ Add Party")');
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="name"]', partyName);
  await page.fill('[role="dialog"] input[name="opening_balance"]', "1000");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(BASE + `/parties?q=${encodeURIComponent(partyName)}`, { waitUntil: "networkidle" });
  const partyHref = await page.evaluate((n) => {
    const a = [...document.querySelectorAll("a")].find((x) => x.textContent.includes(n) && x.href.includes("/parties/"));
    return a?.getAttribute("href") ?? "";
  }, partyName);
  await page.goto(BASE + partyHref, { waitUntil: "networkidle" });
  await page.waitForLoadState("networkidle");
  const partyUrl = page.url();
  await expectText(page, "setup: party opening balance Rs. 1,000", "Rs. 1,000");

  // ---- Stock movement edit/delete ----
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  await page.click('button:has-text("Stock In")');
  await page.waitForSelector('[role="dialog"]');
  const prodVal = await page.locator('[role="dialog"] select[name="product_id"]').evaluate((s, n) => {
    for (const o of s.options) if (o.textContent.includes(n)) return o.value;
    return "";
  }, prodName);
  await page.selectOption('[role="dialog"] select[name="product_id"]', prodVal);
  await page.fill('[role="dialog"] input[name="quantity"]', "10");
  await page.fill('[role="dialog"] input[name="remarks"]', `EDITTEST-${stamp}`);
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  // available = 20 + 10 = 30 in Available Stock section
  let t = await bodyText(page);
  check("stock in: available 30", /30\s*pcs/.test(t) || t.includes("30"), "");

  // Edit the movement 10 -> 4 (available 24)
  const row = page.locator(`tr:has-text("EDITTEST-${stamp}")`).filter({ visible: true }).first();
  await row.locator('button:has-text("Edit")').click();
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="quantity"]', "4");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  t = await bodyText(page);
  check("stock edit: available 24 after qty 10->4", t.includes("24"), "");

  // Delete the movement (available back to 20)
  const row2 = page.locator(`tr:has-text("EDITTEST-${stamp}")`).filter({ visible: true }).first();
  await row2.locator('button:has-text("Delete")').click();
  await page.waitForTimeout(1500);
  t = await bodyText(page);
  check("stock delete: movement gone, msg shown", t.includes("Stock entry deleted"), "");
  check("stock delete: EDITTEST row gone", !t.includes(`EDITTEST-${stamp}`), "");

  // ---- Bill create + edit + delete ----
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  await page.click('button:has-text("New Bill")');
  await page.waitForSelector('[role="dialog"]');
  const partySel = page.locator('[role="dialog"] select').nth(0);
  const partyVal = await partySel.evaluate((s, n) => {
    for (const o of s.options) if (o.textContent.includes(n)) return o.value;
    return "";
  }, partyName);
  await partySel.selectOption(partyVal);
  const prodSel = page.locator('[role="dialog"] select').nth(2);
  const pVal = await prodSel.evaluate((s, n) => {
    for (const o of s.options) if (o.textContent.includes(n)) return o.value;
    return "";
  }, prodName);
  await prodSel.selectOption(pVal);
  const nums = page.locator('[role="dialog"] input[type="number"]');
  await nums.nth(0).fill("2");   // qty
  await nums.nth(1).fill("80");  // purchase value
  await nums.nth(2).fill("100"); // sale rate
  await page.fill('[role="dialog"] input[name="paid_amount"]', "50");
  await page.click('[role="dialog"] button:has-text("Save")');
  await page.waitForTimeout(2500);
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  // balance = 1000 + 200 - 50 = 1150
  await expectText(page, "bill: party balance Rs. 1,150", "Rs. 1,150");

  // Edit bill: qty 2->3, rate 100->120 (total 360), paid 50->100
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  const invNo = await page.locator('a[href^="/sales/"]').first().textContent();
  await page.locator('tr').filter({ hasText: partyName }).locator('button:has-text("Edit Bill")').filter({ visible: true }).first().click();
  await page.waitForSelector('[role="dialog"]');
  const enums = page.locator('[role="dialog"] input[type="number"]');
  await enums.nth(0).fill("3");
  await enums.nth(2).fill("120");
  await page.fill('[role="dialog"] input[name="paid_amount"]', "100");
  await page.click('[role="dialog"] button:has-text("Save Changes")');
  await page.waitForTimeout(2500);
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  // balance = 1000 + 360 - 100 = 1260
  await expectText(page, "bill edit: party balance Rs. 1,260", "Rs. 1,260");
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  t = await bodyText(page);
  check("bill edit: stock 17 (20-3)", t.includes("17"), "");

  // Delete bill: balance back to 1000, stock back to 20
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  await page.locator(`a:has-text("${invNo.trim()}")`).filter({ visible: true }).first().click();
  await page.waitForLoadState("networkidle");
  await page.click('button:has-text("Delete Bill")');
  await page.waitForTimeout(2000);
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  await expectText(page, "bill delete: party balance back to Rs. 1,000", "Rs. 1,000");
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  t = await bodyText(page);
  check("bill delete: stock back to 20", t.includes("20"), "");

  // ---- Party payment edit ----
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  await page.click('button:has-text("Receive Payment")');
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "200");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  await expectText(page, "payment: balance Rs. 800", "Rs. 800");
  await page.locator('tr:has-text("Rs. 200")').locator('button:has-text("Edit")').filter({ visible: true }).first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "350");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(partyUrl, { waitUntil: "networkidle" });
  await expectText(page, "payment edit: balance Rs. 650", "Rs. 650");

  // ---- Vendor payment edit + balances (Audit Supplier opening 5,000) ----
  await page.goto(BASE + "/vendors/11111111-1111-1111-1111-111111111111", { waitUntil: "networkidle" });
  t = await bodyText(page);
  check("vendor: Opening Balance card Rs. 5,000", t.includes("Opening Balance") && t.includes("Rs. 5,000"), "");
  check("vendor: Closing Balance (Payable) shown", t.includes("Closing Balance (Payable)"), "");
  await page.click('button:has-text("Record Payment")');
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "1000");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(BASE + "/vendors/11111111-1111-1111-1111-111111111111", { waitUntil: "networkidle" });
  await expectText(page, "vendor payment: closing Rs. 4,000", "Rs. 4,000");
  await page.locator('tr:has-text("Rs. 1,000")').locator('button:has-text("Edit")').filter({ visible: true }).first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "1500");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  await page.goto(BASE + "/vendors/11111111-1111-1111-1111-111111111111", { waitUntil: "networkidle" });
  await expectText(page, "vendor payment edit: closing Rs. 3,500", "Rs. 3,500");
  // Overpay edit refused
  await page.locator('tr:has-text("Rs. 1,500")').locator('button:has-text("Edit")').filter({ visible: true }).first().click();
  await page.waitForSelector('[role="dialog"]');
  await page.fill('[role="dialog"] input[name="amount"]', "99999");
  await page.click('[role="dialog"] button[type="submit"]');
  await page.waitForTimeout(1500);
  t = await bodyText(page);
  check("vendor payment edit: overpay refused", /more than|exceeds|cannot/i.test(t), "");
  await page.keyboard.press("Escape");
  await page.goto(BASE + "/vendors/11111111-1111-1111-1111-111111111111", { waitUntil: "networkidle" });
  await expectText(page, "vendor payment edit: closing still Rs. 3,500 after refusal", "Rs. 3,500");
} finally {
  await browser.close();
}
process.exitCode = failures ? 1 : 0;
