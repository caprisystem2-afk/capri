// Page-load timing + Supabase request count per page.
// Counts requests via the local proxy log (/tmp/capri-stack/requests.log).
// Run: node tests/perf-timing.mjs [label]

import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const EMAIL = process.env.CAPRI_TEST_EMAIL;
const PASSWORD = process.env.CAPRI_TEST_PASSWORD;
const label = process.argv[2] ?? "run";
const LOG = "/tmp/capri-stack/requests.log";

const ROUTES = [
  ["/", "Dashboard"],
  ["/stock", "Stock"],
  ["/sales", "Sales"],
  ["/parties", "Parties"],
  ["/vendors", "Vendors"],
  ["/expenses", "Expenses"],
  ["/daily", "Daily"],
  ["/reports", "Reports"],
  ["/reports/profit-loss", "P&L"],
  ["/reports/outstanding", "Outstanding"],
  ["/settings", "Settings"],
  ["/chat", "Chat"],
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

console.log(`\n=== ${label} ===`);
console.log("page            time(ms)  db-requests");
let totalReq = 0;
for (const [route, name] of ROUTES) {
  const before = logLines().length;
  const t0 = Date.now();
  await page.goto(BASE + route, { waitUntil: "commit" });
  await page.waitForLoadState("networkidle").catch(() => {});
  const ms = Date.now() - t0;
  await page.waitForTimeout(300);
  const reqs = logLines().slice(before).filter((l) => l.includes("/rest/v1/") || l.includes("/auth/v1/")).length;
  totalReq += reqs;
  console.log(`${name.padEnd(15)} ${String(ms).padStart(7)}  ${reqs}`);
}
console.log(`TOTAL db requests across ${ROUTES.length} pages: ${totalReq}`);
await browser.close();
