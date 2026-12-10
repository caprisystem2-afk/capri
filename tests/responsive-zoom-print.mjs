// Zoom (720px effective = 200% on 1440) + A4 print checks.
// Run: node tests/responsive-zoom-print.mjs   (server on :3100 first)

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
const SHOTS = path.join(DIR, "screenshots", "responsive", "720-zoom");
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(path.join(DIR, "prints"), { recursive: true });

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failures += 1;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 900 } });
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 20000 });

  for (const [route, name] of [
    ["/", "dashboard"],
    ["/sales", "sales"],
    ["/stock", "stock"],
    ["/daily", "daily"],
  ]) {
    await page.goto(BASE + route, { waitUntil: "networkidle" });
    const o = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check(`720px (200% zoom) ${name} no horizontal overflow`, !o);
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  }

  // New Bill modal at 720
  await page.goto(BASE + "/sales", { waitUntil: "networkidle" });
  await page.click('button:has-text("New Bill")');
  await page.waitForSelector('[role="dialog"]', { timeout: 10000 });
  const dlg = await page.evaluate(() => {
    const r = document.querySelector('[role="dialog"]').getBoundingClientRect();
    return { right: Math.round(r.right), w: Math.round(r.width) };
  });
  check("720px New Bill modal fits", dlg.right <= 721, JSON.stringify(dlg));
  await page.screenshot({ path: path.join(SHOTS, "modal-new-bill.png") });
  await page.keyboard.press("Escape");

  // Print: invoice A4, table present, single page
  await page.goto(`${BASE}/sales/${state.invoiceId}`, { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  const printText = await page.evaluate(() => document.body.innerText);
  check("print invoice shows items table headers", printText.includes("Purchase Value") && printText.includes("Line Total"));
  check("print invoice shows INV-0001", printText.includes("INV-0001"));
  const cardsVisibleInPrint = await page.evaluate(() => {
    const els = [...document.querySelectorAll("div")].filter((d) => d.className.includes("print:hidden"));
    return els.some((d) => d.offsetParent !== null && d.getBoundingClientRect().height > 0);
  });
  check("print invoice hides phone cards", !cardsVisibleInPrint);
  await page.pdf({ path: path.join(DIR, "prints", "invoice-responsive.pdf"), format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });

  await page.goto(BASE + "/reports/profit-loss", { waitUntil: "networkidle" });
  await page.pdf({ path: path.join(DIR, "prints", "profit-loss-responsive.pdf"), format: "A4", printBackground: true });
  check("print P&L pdf written", fs.existsSync(path.join(DIR, "prints", "profit-loss-responsive.pdf")));
} finally {
  await browser.close();
}
process.exitCode = failures ? 1 : 0;
