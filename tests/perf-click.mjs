// Click-navigation timing: click each nav link, measure time to
// skeleton (instant feedback) and time to real content.
// Run: node tests/perf-click.mjs [label]

import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const EMAIL = process.env.CAPRI_TEST_EMAIL;
const PASSWORD = process.env.CAPRI_TEST_PASSWORD;
const label = process.argv[2] ?? "run";
const LOG = "/tmp/capri-stack/requests.log";

const NAV = [
  ["Stock", "Stock"],
  ["Sales & Billing", "Sales & Billing"],
  ["Parties", "Parties (Receivable)"],
  ["Vendors", "Vendors (Payable)"],
  ["Expenses", "Expenses"],
  ["Daily", "Daily"],
  ["Reports", "Reports"],
  ["Settings", "Settings"],
  ["Dashboard", "Dashboard"],
];

function logLines() {
  try { return fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean); }
  catch { return []; }
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(BASE + "/login", { waitUntil: "networkidle" });
await page.fill('input[name="email"]', EMAIL);
await page.fill('input[name="password"]', PASSWORD);
await page.click('button[type="submit"]');
await page.waitForURL(BASE + "/", { timeout: 20000 });
await page.waitForTimeout(500);

console.log(`\n=== click navigation: ${label} ===`);
console.log("page            skeleton(ms)  content(ms)  db-requests");
let totalReq = 0;
for (const [linkText, heading] of NAV) {
  const before = logLines().length;
  const link = page.locator(`header nav a:has-text("${linkText}")`).first();
  await link.hover();
  await page.waitForTimeout(150); // hover prefetch head start, like a real user
  const t0 = Date.now();
  await link.click();
  // skeleton or content, whichever first
  let skeletonMs = -1;
  const skel = page.locator('text=Loading…').first();
  const head = page.locator(`h1:has-text("${heading}")`).first();
  await Promise.race([
    skel.waitFor({ state: "attached", timeout: 5000 }).then(() => { skeletonMs = Date.now() - t0; }).catch(() => {}),
    head.waitFor({ state: "visible", timeout: 15000 }).catch(() => {}),
  ]);
  await head.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  const contentMs = Date.now() - t0;
  await page.waitForTimeout(300);
  const reqs = logLines().slice(before).filter((l) => l.includes("/rest/v1/") || l.includes("/auth/v1/")).length;
  totalReq += reqs;
  console.log(`${linkText.padEnd(15)} ${String(skeletonMs).padStart(11)}  ${String(contentMs).padStart(10)}  ${reqs}`);
}
console.log(`TOTAL db requests: ${totalReq}`);
await browser.close();
