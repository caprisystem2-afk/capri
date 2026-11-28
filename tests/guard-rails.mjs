// Phase 5 — guard-rail tests (run AFTER the §4.1 replay, while its data
// is intact). Drives the LIVE app (server on :3100) in real Chromium.
//  G1 over-sell blocked, nothing saves
//  G2 bill delete restores stock + balance
//  G3 invoice numbers are never reused after delete
//  G4 standalone payment reduces the balance
//  G5 over-payment shows as Credit
//  G6 deleting the second bill reverses it cleanly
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
const { partyId, productId, invoiceId } = state;

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}
async function bodyText(page) {
  return (await page.textContent("body")) ?? "";
}
async function stockQty(page) {
  await page.goto(BASE + "/stock", { waitUntil: "networkidle" });
  const row = page.locator("tr", { hasText: "Item A" }).first();
  return ((await row.locator("td").nth(2).textContent()) ?? "").trim();
}
async function pickParty(page, form, partyId) {
  // The Receive Payment modal shows a party <select> when several
  // parties exist, but a fixed hidden input (now with the party name
  // shown) when there is only one active party.
  const select = form.locator('select[name="party_id"]');
  if ((await select.count()) > 0) {
    await select.selectOption(partyId);
  } else {
    const hidden = await form.locator('input[type="hidden"][name="party_id"]').getAttribute("value");
    check("payment form is fixed to the only party", hidden === partyId, hidden ?? "");
    const shown = await bodyText(page);
    check("payment form shows which party the payment is for", shown.includes("Ali Traders"));
  }
}
// New Bill and Receive Payment are modals now: open them from /sales
// and /parties, then return the form inside the open dialog.
async function openBillModal(page) {
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "+ New Bill" }).first().click();
  return page.getByRole("dialog").locator("form");
}
async function openPaymentModal(page) {
  await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Receive Payment" }).click();
  return page.getByRole("dialog").locator("form");
}
async function partyBalanceText(page) {
  await page.goto(BASE + "/parties/" + partyId, { waitUntil: "networkidle" });
  return bodyText(page);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("dialog", (d) => d.accept());
try {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });

  // --- G1: over-sell blocked (stock is 0 after the §4.1 bill) ---
  const billForm = await openBillModal(page);
  await billForm.locator("select").first().selectOption(partyId);
  const itemsSection = billForm.locator("section").nth(1);
  await itemsSection.locator("select").first().selectOption(productId);
  const g1Inputs = itemsSection.locator('input[type="number"]');
  await g1Inputs.nth(0).fill("1");
  // Fill the bill-line rates too, so the ONLY reason Save is
  // disabled is the over-sell — not a missing purchase value/rate.
  await g1Inputs.nth(1).fill("120");
  await g1Inputs.nth(2).fill("150");
  await page.waitForTimeout(500);
  let body = await bodyText(page);
  check("G1 — over-sell shows a clear warning", body.includes("Only 0 pcs available"), body.match(/Only \d+ pcs available/)?.[0] ?? "");
  const saveDisabled = await billForm.getByRole("button", { name: "Save", exact: true }).isDisabled();
  check("G1 — Save button is disabled while over-selling", saveDisabled);
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("G1 — no new bill was saved (still only INV-0001)", body.includes("INV-0001") && !body.includes("INV-0002"));

  // --- G2: delete INV-0001 restores stock + balance ---
  await page.goto(BASE + `/sales/${invoiceId}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Delete/i }).click();
  await page.waitForURL(BASE + "/sales*", { timeout: 15000 });
  await page.waitForTimeout(800);
  body = await bodyText(page);
  check("G2 — delete confirms on the sales list", body.includes("deleted") && body.includes("Stock was returned"));
  check("G2 — bill is gone from the list", (await page.locator(`a[href="/sales/${invoiceId}"]`).count()) === 0);
  check("G2 — stock is back to 100", (await stockQty(page)) === "100");
  body = await partyBalanceText(page);
  check("G2 — party balance is back to Rs. 20,000", body.includes("Rs. 20,000") && !body.includes("Rs. 25,000"));

  // --- G3: next bill gets INV-0002 (number never reused) ---
  const form2 = await openBillModal(page);
  await form2.locator("select").first().selectOption(partyId);
  const items2 = form2.locator("section").nth(1);
  await items2.locator("select").first().selectOption(productId);
  const g3Inputs = items2.locator('input[type="number"]');
  await g3Inputs.nth(0).fill("10");
  await g3Inputs.nth(1).fill("120");
  await g3Inputs.nth(2).fill("150");
  await page.waitForTimeout(400);
  body = await bodyText(page);
  check("G3 — new bill is Rs. 1,500 (10 × 150)", body.includes("Rs. 1,500"));
  await form2.getByRole("button", { name: "Save & Print" }).click();
  await page.waitForURL(/\/sales\/[0-9a-f-]+$/, { timeout: 15000 });
  const invoice2Url = page.url();
  const invoice2Id = invoice2Url.split("/").pop();
  body = await bodyText(page);
  check("G3 — replacement bill is INV-0002, not INV-0001", body.includes("INV-0002") && !body.includes("INV-0001"));
  check("G3 — stock is 90 after the 10-pc bill", (await stockQty(page)) === "90");
  body = await partyBalanceText(page);
  check("G3 — party balance is Rs. 21,500 (20,000 + 1,500)", body.includes("Rs. 21,500"));

  // --- G4: standalone payment reduces the balance ---
  const payForm = await openPaymentModal(page);
  await pickParty(page, payForm, partyId);
  await payForm.locator('input[name="amount"]').fill("500");
  await payForm.getByRole("button", { name: "Receive Payment" }).click();
  await page.waitForTimeout(1200);
  body = await partyBalanceText(page);
  check("G4 — standalone payment of Rs. 500: balance Rs. 21,000", body.includes("Rs. 21,000"));

  // --- G5: over-payment shows as Credit ---
  const payForm2 = await openPaymentModal(page);
  await pickParty(page, payForm2, partyId);
  await payForm2.locator('input[name="amount"]').fill("25000");
  await payForm2.getByRole("button", { name: "Receive Payment" }).click();
  await page.waitForTimeout(1200);
  body = await partyBalanceText(page);
  check("G5 — over-payment shows as Credit Rs. 4,000", body.includes("Credit Rs. 4,000"), body.match(/Credit Rs\. [\d,]+/)?.[0] ?? "");

  // --- G6: deleting the second bill reverses it (payments stay) ---
  await page.goto(BASE + `/sales/${invoice2Id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Delete/i }).click();
  await page.waitForURL(BASE + "/sales*", { timeout: 15000 });
  await page.waitForTimeout(800);
  check("G6 — stock is back to 100", (await stockQty(page)) === "100");
  body = await partyBalanceText(page);
  check("G6 — balance is Credit Rs. 5,500 (20,000 − 500 − 25,000 payments)", body.includes("Credit Rs. 5,500"), body.match(/Credit Rs\. [\d,]+/)?.[0] ?? "");
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  body = await bodyText(page);
  check("G6 — no bills remain", body.includes("No bills yet"));
} catch (e) {
  console.log("ERROR:", e?.message ?? e);
  failures += 1;
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nGUARDS: all checks passed." : `\nGUARDS: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
