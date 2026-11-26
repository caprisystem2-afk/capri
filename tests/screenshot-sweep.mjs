// Phase 5 — screenshot sweep, print check, backup/restore end-to-end.
// Drives the LIVE app (server on :3100) in real Chromium via Playwright.
// Run AFTER tests/section-4-1-replay.mjs (it needs the §4.1 invoice).
// Screenshots: tests/screenshots/<desktop|mobile>/*.png
// Print PDFs:  tests/prints/invoice.pdf, tests/prints/profit-loss.pdf
// Exits non-zero on any failure. Imports nothing from the app except over HTTP.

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
const state = JSON.parse(fs.readFileSync("/tmp/capri-phase5/replay-state.json", "utf8"));

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}

const ROUTES = [
  ["/login", "login", false],
  ["/", "dashboard", true],
  ["/stock", "stock", true],
  ["/sales", "sales", true],
  [`/sales/${state.invoiceId}`, "sales-invoice", true],
  ["/parties", "parties", true],
  [`/parties/${state.partyId}`, "party-detail", true],
  ["/expenses", "expenses", true],
  ["/reports", "reports", true],
  ["/reports/daily-sales", "report-daily-sales", true],
  ["/reports/stock", "report-stock", true],
  ["/reports/outstanding", "report-outstanding", true],
  ["/reports/payments", "report-payments", true],
  ["/reports/expenses", "report-expenses", true],
  ["/reports/profit-loss", "report-profit-loss", true],
  ["/settings", "settings", true],
];

const browser = await chromium.launch();

async function login(page) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });
}

try {
  // ---- Screenshot sweep: every route, desktop + mobile ----
  for (const [label, vp] of [
    ["desktop", { width: 1280, height: 900 }],
    ["mobile", { width: 390, height: 844 }],
  ]) {
    const dir = path.join(DIR, "screenshots", label);
    fs.mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: vp });
    page.on("pageerror", (e) => console.log(`PAGE ERROR (${label}):`, String(e)));
    for (const [route, name, needsAuth] of ROUTES) {
      if (needsAuth) {
        // (re)login if we were bounced to /login
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        if (page.url().includes("/login")) await login(page);
        if (route !== "/") await page.goto(BASE + route, { waitUntil: "networkidle" });
      } else {
        // /login shot must be logged out: use a fresh context page
        const anon = await browser.newPage({ viewport: vp });
        await anon.goto(BASE + route, { waitUntil: "networkidle" });
        await anon.waitForTimeout(600);
        await anon.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
        const ov = await anon.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        check(`sweep ${label}/${name} — no horizontal overflow`, ov <= 0, `overflow ${ov}px`);
        await anon.close();
        continue;
      }
      await page.waitForTimeout(700);
      const status = await page.evaluate(() => document.title + " | " + location.pathname);
      await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
      const ov = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      check(`sweep ${label}/${name} — no horizontal overflow`, ov <= 0, `overflow ${ov}px (${status})`);
      const body = (await page.textContent("body")) ?? "";
      check(`sweep ${label}/${name} — page rendered content`, body.trim().length > 100, `${body.trim().length} chars`);
    }
    await page.close();
  }

  // ---- Modal shots: New Bill on /sales, Receive Payment on /parties ----
  // (The old /sales/new and /payments/new routes now redirect, so they
  // would only duplicate the /sales and /parties shots.)
  for (const [label, vp] of [
    ["desktop", { width: 1280, height: 900 }],
    ["mobile", { width: 390, height: 844 }],
  ]) {
    const dir = path.join(DIR, "screenshots", label);
    const page = await browser.newPage({ viewport: vp });
    page.on("pageerror", (e) => console.log(`PAGE ERROR (${label}):`, String(e)));
    await login(page);
    await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "+ New Bill" }).first().click();
    await page.waitForTimeout(500);
    check(`sweep ${label}/sales-new-bill-modal — modal opened`, (await page.getByRole("dialog").count()) === 1);
    await page.screenshot({ path: path.join(dir, "sales-new-bill-modal.png"), fullPage: true });
    await page.keyboard.press("Escape");
    await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Receive Payment" }).click();
    await page.waitForTimeout(500);
    check(`sweep ${label}/payments-new-modal — modal opened`, (await page.getByRole("dialog").count()) === 1);
    await page.screenshot({ path: path.join(dir, "payments-new-modal.png"), fullPage: true });
    await page.close();
  }

  // ---- Interactivity probe: "+ Add Row" in the New Bill modal adds a row ----
  const probe = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await login(probe);
  await probe.goto(BASE + "/sales", { waitUntil: "networkidle" });
  await probe.getByRole("button", { name: "+ New Bill" }).first().click();
  const billDialog = probe.getByRole("dialog");
  const rowsBefore = await billDialog.locator("form section").nth(1).locator("select").count();
  await billDialog.getByRole("button", { name: "+ Add Row" }).click();
  await probe.waitForTimeout(500);
  const rowsAfter = await billDialog.locator("form section").nth(1).locator("select").count();
  check("probe — '+ Add Row' in the New Bill modal adds a row", rowsAfter === rowsBefore + 1, `${rowsBefore} -> ${rowsAfter}`);

  // ---- Print check: invoice + P&L as A4 PDFs ----
  const printDir = path.join(DIR, "prints");
  fs.mkdirSync(printDir, { recursive: true });
  await probe.goto(BASE + `/sales/${state.invoiceId}`, { waitUntil: "networkidle" });
  await probe.waitForTimeout(500);
  await probe.pdf({ path: path.join(printDir, "invoice.pdf"), format: "A4", printBackground: false });
  await probe.goto(BASE + "/reports/profit-loss", { waitUntil: "networkidle" });
  await probe.waitForTimeout(500);
  await probe.pdf({ path: path.join(printDir, "profit-loss.pdf"), format: "A4", printBackground: false });
  check("print — invoice.pdf written", fs.existsSync(path.join(printDir, "invoice.pdf")));
  check("print — profit-loss.pdf written", fs.existsSync(path.join(printDir, "profit-loss.pdf")));
  await probe.close();

  // ---- Backup / restore end-to-end (while §4.1 data is intact) ----
  const ctx = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  ctx.on("dialog", (d) => d.accept());
  await login(ctx);
  const res = await ctx.request.get(BASE + "/api/backup");
  check("backup — export returns 200", res.ok(), `status ${res.status()}`);
  const backupPath = path.join(DIR, "backups", "section-4-1-backup.json");
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(backupPath, await res.text());
  const bak = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  check("backup — contains Ali Traders + INV-0001", bak.data.parties.some((p) => p.name === "Ali Traders") && bak.data.invoices.some((i) => i.invoice_no === "INV-0001"));

  // Marker product, then restore the backup taken seconds before.
  await ctx.goto(BASE + "/stock", { waitUntil: "networkidle" });
  await ctx.getByRole("button", { name: "+ Add Product" }).first().click();
  const addForm = ctx.getByRole("dialog").locator("form");
  await addForm.locator('input[name="name"]').fill("MARKER-DELETE-ME");
  await addForm.locator('input[name="purchase_rate"]').fill("1");
  await addForm.locator('input[name="sale_rate"]').fill("2");
  await addForm.getByRole("button", { name: "Add Product" }).click();
  await ctx.waitForTimeout(1200);
  let body = (await ctx.textContent("body")) ?? "";
  check("backup — marker product created", body.includes("MARKER-DELETE-ME"));
  await ctx.goto(BASE + "/settings", { waitUntil: "networkidle" });
  const restoreForm = ctx.locator("form", { has: ctx.getByRole("button", { name: "Restore Backup" }) });
  await restoreForm.locator('input[type="file"]').setInputFiles(backupPath);
  await restoreForm.getByRole("button", { name: "Restore Backup" }).click();
  await ctx.waitForTimeout(2000);
  body = (await ctx.textContent("body")) ?? "";
  check("backup — restore reports success", body.includes("Backup restored"));
  await ctx.goto(BASE + "/stock", { waitUntil: "networkidle" });
  body = (await ctx.textContent("body")) ?? "";
  check("backup — marker product is gone after restore", !body.includes("MARKER-DELETE-ME"));
  await ctx.goto(BASE + "/parties/" + state.partyId, { waitUntil: "networkidle" });
  body = (await ctx.textContent("body")) ?? "";
  check("backup — §4.1 data intact (balance Rs. 25,000)", body.includes("Rs. 25,000"));
  check("backup — §4.1 data intact (ledger Bill #INV-0001)", body.includes("Bill #INV-0001"));
  await ctx.close();
} catch (e) {
  console.log("ERROR:", e?.message ?? e);
  failures += 1;
} finally {
  await browser.close();
}

console.log(failures === 0 ? "\nSWEEP: all checks passed." : `\nSWEEP: ${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
