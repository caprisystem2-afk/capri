// Responsive audit: every route x widths, asserts zero page-level
// horizontal overflow, lists overflowing elements + small tap targets.
// Run: node tests/responsive-audit.mjs   (server on :3100 first)
// Screenshots: tests/screenshots/responsive/<width>/<name>.png
// Exit non-zero if any page overflows at any width.

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const TEST_EMAIL = process.env.CAPRI_TEST_EMAIL;
const TEST_PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error("Set CAPRI_TEST_EMAIL and CAPRI_TEST_PASSWORD.");
  process.exit(1);
}
const DIR = path.dirname(fileURLToPath(import.meta.url));
const state = JSON.parse(fs.readFileSync("/tmp/capri-phase5/replay-state.json", "utf8"));
const VENDOR_ID = process.env.AUDIT_VENDOR_ID ?? "11111111-1111-1111-1111-111111111111";
const WIDTHS = [360, 390, 768, 1024, 1440];
const SHOTS = process.env.AUDIT_SHOTS ?? "1";

const ROUTES = [
  ["/login", "login", false],
  ["/", "dashboard", true],
  ["/daily", "daily", true],
  ["/stock", "stock", true],
  ["/sales", "sales", true],
  [`/sales/${state.invoiceId}`, "sales-invoice", true],
  ["/parties", "parties", true],
  [`/parties/${state.partyId}`, "party-detail", true],
  ["/vendors", "vendors", true],
  [`/vendors/${VENDOR_ID}`, "vendor-detail", true],
  ["/expenses", "expenses", true],
  ["/reports", "reports", true],
  ["/reports/daily-sales", "report-daily-sales", true],
  ["/reports/stock", "report-stock", true],
  ["/reports/outstanding", "report-outstanding", true],
  ["/reports/payments", "report-payments", true],
  ["/reports/expenses", "report-expenses", true],
  ["/reports/profit-loss", "report-profit-loss", true],
  ["/settings", "settings", true],
  ["/chat", "chat", true],
];

// Modals to open at 360 + 390: [route, buttonText, name]
const MODALS = [
  ["/sales", "New Bill", "modal-new-bill"],
  ["/stock", "Add Product", "modal-add-product"],
  ["/parties", "Add Party", "modal-add-party"],
  ["/vendors", "Add Vendor", "modal-add-vendor"],
  ["/expenses", "Add Expense", "modal-add-expense"],
  ["/daily", "+ Entry Add Karo", "modal-daily-entry"],
];

let failures = 0;
let total = 0;
const issues = [];

async function login(page) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 20000 });
}

async function auditPage(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const overflow = de.scrollWidth > de.clientWidth + 1;
    const bad = [];
    if (overflow) {
      const vw = de.clientWidth;
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) {
          // skip elements inside an intentional horizontal scroller
          let p = el.parentElement, inScroller = false;
          while (p) {
            const cs = getComputedStyle(p);
            if (cs.overflowX === "auto" || cs.overflowX === "scroll") { inScroller = true; break; }
            p = p.parentElement;
          }
          if (!inScroller) {
            bad.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ").slice(0, 3).join(".") : ""} w=${Math.round(r.width)} right=${Math.round(r.right)} "${(el.textContent || "").trim().slice(0, 40)}"`);
            if (bad.length >= 6) break;
          }
        }
      }
    }
    const small = [];
    for (const el of document.querySelectorAll("button, a, input, select")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.height < 36 && el.offsetParent !== null) {
        small.push(`${el.tagName.toLowerCase()} h=${Math.round(r.height)} "${(el.textContent || el.value || "").trim().slice(0, 30)}"`);
        if (small.length >= 8) break;
      }
    }
    return { overflow, sw: de.scrollWidth, cw: de.clientWidth, bad, small };
  });
}

const browser = await chromium.launch();
try {
  for (const width of WIDTHS) {
    const dir = path.join(DIR, "screenshots", "responsive", String(width));
    fs.mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width, height: width < 500 ? 740 : 900 } });
    page.on("pageerror", (e) => console.log(`PAGE ERROR (${width}):`, String(e).slice(0, 160)));
    await login(page);
    for (const [route, name, needsAuth] of ROUTES) {
      total += 1;
      let p = page;
      if (!needsAuth) {
        p = await browser.newPage({ viewport: { width, height: width < 500 ? 740 : 900 } });
      }
      await p.goto(BASE + route, { waitUntil: "networkidle" });
      if (needsAuth && p.url().includes("/login")) { await login(p); await p.goto(BASE + route, { waitUntil: "networkidle" }); }
      await p.waitForTimeout(500);
      const a = await auditPage(p);
      const ok = !a.overflow;
      if (!ok) { failures += 1; issues.push(`[${width}] ${name}: overflow sw=${a.sw} cw=${a.cw} :: ${a.bad.join(" | ")}`); }
      if (a.small.length) issues.push(`[${width}] ${name}: small targets :: ${a.small.join(" | ")}`);
      console.log(`${ok ? "PASS" : "FAIL"}  ${width}px ${name} sw=${a.sw} cw=${a.cw}`);
      if (SHOTS === "1") await p.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
      if (!needsAuth) await p.close();
    }
    // modals at phone widths
    if (width === 360 || width === 390) {
      for (const [route, btn, name] of MODALS) {
        total += 1;
        await page.goto(BASE + route, { waitUntil: "networkidle" });
        const b = page.locator(`button:has-text("${btn}")`).first();
        if ((await b.count()) === 0) { console.log(`SKIP  ${width}px ${name} (button "${btn}" not found)`); continue; }
        await b.click();
        await page.waitForSelector('[role="dialog"]', { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(500);
        const a = await auditPage(page);
        const dlg = await page.evaluate(() => {
          const d = document.querySelector('[role="dialog"]');
          if (!d) return null;
          const r = d.getBoundingClientRect();
          return { w: Math.round(r.width), right: Math.round(r.right), h: Math.round(r.height), vh: innerHeight };
        });
        const dlgOk = dlg && dlg.right <= width + 1;
        const ok = !a.overflow && dlgOk;
        if (!ok) { failures += 1; issues.push(`[${width}] ${name}: overflow=${a.overflow} dialog=${JSON.stringify(dlg)} :: ${a.bad.join(" | ")}`); }
        if (a.small.length) issues.push(`[${width}] ${name}: small targets :: ${a.small.join(" | ")}`);
        console.log(`${ok ? "PASS" : "FAIL"}  ${width}px ${name} dialog=${JSON.stringify(dlg)}`);
        if (SHOTS === "1") await page.screenshot({ path: path.join(dir, `${name}.png`) });
        await page.keyboard.press("Escape").catch(() => {});
        await page.waitForTimeout(300);
      }
      // chatbot fab panel
      total += 1;
      await page.goto(BASE + "/", { waitUntil: "networkidle" });
      const fab = page.locator('button[aria-label*="hat" i], button:has-text("Chat")').last();
      if ((await fab.count()) > 0) {
        await fab.click().catch(() => {});
        await page.waitForTimeout(700);
        const a = await auditPage(page);
        if (a.overflow) { failures += 1; issues.push(`[${width}] chat-fab: overflow :: ${a.bad.join(" | ")}`); }
        console.log(`${a.overflow ? "FAIL" : "PASS"}  ${width}px chat-fab`);
        if (SHOTS === "1") await page.screenshot({ path: path.join(dir, "chat-fab.png") });
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`\n=== ${total - failures}/${total} checks passed ===`);
if (issues.length) {
  console.log("\n--- ISSUES ---");
  for (const i of issues) console.log(i);
}
fs.writeFileSync(path.join(DIR, "screenshots", "responsive", "issues.txt"), issues.join("\n"));
process.exitCode = failures ? 1 : 0;
