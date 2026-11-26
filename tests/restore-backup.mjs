// Restore a backup file through the Settings UI (the app's own restore).
// Usage: node tests/restore-backup.mjs <backup-file.json>
// Exits non-zero unless the page reports "Backup restored".
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";

// Test login comes from env, never hardcoded (Supabase Auth owner account).
const TEST_EMAIL = process.env.CAPRI_TEST_EMAIL;
const TEST_PASSWORD = process.env.CAPRI_TEST_PASSWORD;
if (!TEST_EMAIL || !TEST_PASSWORD) {
  console.error("Set CAPRI_TEST_EMAIL and CAPRI_TEST_PASSWORD to run this test.");
  process.exit(1);
}
const file = process.argv[2];
if (!file) {
  console.error("Usage: node tests/restore-backup.mjs <backup-file.json>");
  process.exit(2);
}

const browser = await chromium.launch();
const page = await browser.newPage();
page.on("dialog", (d) => d.accept());
try {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 15000 });
  await page.goto(BASE + "/settings", { waitUntil: "networkidle" });
  const form = page.locator("form", { has: page.getByRole("button", { name: "Restore Backup" }) });
  await form.locator('input[type="file"]').setInputFiles(file);
  await form.getByRole("button", { name: "Restore Backup" }).click();
  await page.waitForTimeout(2000);
  const body = (await page.textContent("body")) ?? "";
  if (body.includes("Backup restored")) {
    console.log("RESTORE OK:", file);
  } else {
    console.log("RESTORE FAILED — page text:", body.slice(0, 500));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
