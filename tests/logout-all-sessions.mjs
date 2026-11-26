// Phase 5 cleanup helper: log out every session the test runs created,
// through the app's own Logout button (one browser context per token).
// sessions.json is not part of a backup, so restore leaves it alone;
// this is the app-only way to return it to empty.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const sessions = JSON.parse(fs.readFileSync("data/sessions.json", "utf8"));
console.log(`Logging out ${sessions.length} session(s)...`);
const browser = await chromium.launch();
let done = 0;
for (const s of sessions) {
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "tss_session", value: s.token, domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" }).catch(() => {});
  if (page.url().includes("/login")) {
    done += 1; // already invalid/expired
    await ctx.close();
    continue;
  }
  await page.getByRole("button", { name: "Logout" }).click().catch(() => {});
  await page.waitForURL(BASE + "/login", { timeout: 10000 }).catch(() => {});
  done += 1;
  await ctx.close();
}
await browser.close();
const remaining = JSON.parse(fs.readFileSync("data/sessions.json", "utf8"));
console.log(`Logged out ${done}/${sessions.length}; sessions.json now has ${remaining.length} row(s).`);
process.exit(remaining.length === 0 ? 0 : 1);
