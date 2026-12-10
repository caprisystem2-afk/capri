// Modal sweep: open EVERY modal at 360 + 768, assert it fits the
// viewport, scrolls internally when tall, has no clipped content,
// and screenshot each at 360.
// Run: node tests/modal-sweep.mjs   (server on :3100 first)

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
const VENDOR_ID = process.env.AUDIT_VENDOR_ID ?? "11111111-1111-1111-1111-111111111111";

let failures = 0;
let total = 0;
const issues = [];
function check(name, ok, detail = "") {
  total += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!ok) { failures += 1; issues.push(`${name}: ${detail}`); }
}

async function login(page) {
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', TEST_EMAIL);
  await page.fill('input[name="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(BASE + "/", { timeout: 20000 });
}

async function inspectDialog(page, name, width) {
  const info = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const scroller = d.querySelector(":scope > div:last-child");
    const sr = scroller ? scroller.getBoundingClientRect() : null;
    // any element clipped horizontally inside the dialog?
    let clipped = [];
    for (const el of d.querySelectorAll("*")) {
      const er = el.getBoundingClientRect();
      if (er.width > 0 && (er.right > r.right + 1 || er.left < r.left - 1)) {
        clipped.push(`${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 30)}" right=${Math.round(er.right)} dlgRight=${Math.round(r.right)}`);
        if (clipped.length >= 4) break;
      }
    }
    // buttons inside dialog: heights
    const btns = [...d.querySelectorAll("button")].map((b) => ({
      t: (b.textContent || "").trim().slice(0, 24),
      h: Math.round(b.getBoundingClientRect().height),
    }));
    const smallBtns = btns.filter((b) => b.h > 0 && b.h < 36);
    return {
      left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
      w: Math.round(r.width), h: Math.round(r.height),
      scrollable: scroller ? scroller.scrollHeight > scroller.clientHeight : false,
      scrollH: scroller ? scroller.scrollHeight : 0,
      clientH: scroller ? scroller.clientHeight : 0,
      scrollerBottom: sr ? Math.round(sr.bottom) : 0,
      clipped, smallBtns,
      bodyOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  check(`${width}px ${name}: dialog present`, !!info);
  if (!info) return;
  check(`${width}px ${name}: fits viewport width`, info.left >= -1 && info.right <= width + 1, JSON.stringify(info));
  check(`${width}px ${name}: no page overflow`, !info.bodyOverflow);
  check(`${width}px ${name}: no clipped content`, info.clipped.length === 0, info.clipped.join(" | "));
  if (info.scrollable) {
    // prove internal scroll actually moves
    const moved = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]');
      const s = d.querySelector(":scope > div:last-child");
      s.scrollTop = s.scrollHeight;
      return s.scrollTop > 0;
    });
    check(`${width}px ${name}: tall content scrolls internally`, moved, `scrollH=${info.scrollH} clientH=${info.clientH}`);
  }
  if (info.smallBtns.length) {
    issues.push(`[${width}] ${name}: small buttons ${JSON.stringify(info.smallBtns)}`);
  }
}

async function openModal(page, route, buttonText, name, width, shotDir, extra) {
  await page.goto(BASE + route, { waitUntil: "networkidle" });
  const b = buttonText.startsWith("css:")
    ? page.locator(buttonText.slice(4)).filter({ visible: true }).first()
    : page.locator(`button:visible:has-text("${buttonText}")`).first();
  if ((await b.count()) === 0) { check(`${width}px ${name}: trigger "${buttonText}" exists`, false); return; }
  await b.scrollIntoViewIfNeeded();
  await b.click();
  const opened = await page.waitForSelector('[role="dialog"]', { timeout: 10000 }).then(() => true).catch(() => false);
  check(`${width}px ${name}: opens`, opened);
  if (!opened) return;
  await page.waitForTimeout(400);
  if (extra) await extra(page);
  await inspectDialog(page, name, width);
  if (width === 360) await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
}

const browser = await chromium.launch();
try {
  for (const [width, height] of [[360, 740], [768, 1024]]) {
    const shotDir = path.join(DIR, "screenshots", "responsive", "modals-360");
    fs.mkdirSync(shotDir, { recursive: true });
    const page = await browser.newPage({ viewport: { width, height } });
    page.on("pageerror", (e) => console.log(`PAGE ERROR (${width}):`, String(e).slice(0, 160)));
    page.on("dialog", (d) => d.dismiss());
    await login(page);

    await openModal(page, "/stock", "Add Product", "add-product", width, shotDir);
    await openModal(page, "/stock", "Stock In", "stock-in", width, shotDir);
    await openModal(page, "/stock", "Adjust Stock", "adjust-stock", width, shotDir);
    await openModal(page, "/stock", "Import Excel", "import-excel", width, shotDir);
    await openModal(page, "/stock", "Edit", "edit-product", width, shotDir);

    await openModal(page, "/sales", "New Bill", "new-bill", width, shotDir, async (p) => {
      // add two more item rows: tall modal must scroll internally
      const add = p.locator('[role="dialog"] button:visible:has-text("Add Item")').first();
      if ((await add.count()) > 0) { await add.click(); await add.click(); await p.waitForTimeout(300); }
    });

    await openModal(page, "/sales", "Edit Bill", "edit-bill", width, shotDir);
    await openModal(page, "/stock", "css:section:has-text(\"Stock History\") button:has-text(\"Edit\")", "edit-movement", width, shotDir);

    await openModal(page, "/parties", "Add Party", "add-party", width, shotDir);
    await openModal(page, "/parties", "Receive Payment", "receive-payment", width, shotDir);
    await openModal(page, "/parties", "Edit", "edit-party", width, shotDir);

    await openModal(page, "/vendors", "Add Vendor", "add-vendor", width, shotDir);
    await openModal(page, "/vendors", "Edit", "edit-vendor", width, shotDir);
    await openModal(page, `/vendors/${VENDOR_ID}`, "Record Payment", "record-payment", width, shotDir);

    // Party payment edit + vendor payment edit need rows: create them via UI once per width run
    await page.goto(BASE + "/parties", { waitUntil: "networkidle" });
    const partyHref = await page.evaluate(() => {
      const a = [...document.querySelectorAll('a[href^="/parties/"]')].find((x) => x.getClientRects().length > 0);
      return a?.getAttribute("href") ?? "";
    });
    if (partyHref) {
      await page.goto(BASE + partyHref, { waitUntil: "networkidle" });
      const rp = page.locator('button:visible:has-text("Receive Payment")').first();
      if ((await rp.count()) > 0) {
        await rp.click();
        await page.waitForSelector('[role="dialog"]', { timeout: 10000 }).catch(() => {});
        await page.fill('[role="dialog"] input[name="amount"]', "50").catch(() => {});
        await page.click('[role="dialog"] button[type="submit"]').catch(() => {});
        await page.waitForTimeout(1500);
      }
      await openModal(page, partyHref, "css:section:has-text(\"Payments\") button:has-text(\"Edit\")", "edit-payment", width, shotDir);
    }
    await page.goto(BASE + `/vendors/${VENDOR_ID}`, { waitUntil: "networkidle" });
    const vp = page.locator('button:visible:has-text("Record Payment")').first();
    if ((await vp.count()) > 0) {
      await vp.click();
      await page.waitForSelector('[role="dialog"]', { timeout: 10000 }).catch(() => {});
      await page.fill('[role="dialog"] input[name="amount"]', "10").catch(() => {});
      await page.click('[role="dialog"] button[type="submit"]').catch(() => {});
      await page.waitForTimeout(1500);
    }
    await openModal(page, `/vendors/${VENDOR_ID}`, "css:section:has-text(\"Vendor payment history\") button:has-text(\"Edit\")", "edit-vendor-payment", width, shotDir);

    await openModal(page, "/expenses", "Add Expense", "add-expense", width, shotDir);
    await openModal(page, "/expenses", "Edit", "edit-expense", width, shotDir);
    await openModal(page, "/expenses", "Add Category", "add-category", width, shotDir);
    await openModal(page, "/expenses", "Rename", "rename-category", width, shotDir);

    await openModal(page, "/daily", "Bank Balance Set Karo", "daily-bank", width, shotDir);
    await openModal(page, "/daily", "+ Entry Add Karo", "daily-entry", width, shotDir, async (p) => {
      // switch type to vendor payment: conditional fields must fit too
      const sel = p.locator('[role="dialog"] select[name="entry_type"]');
      if ((await sel.count()) > 0) { await sel.selectOption("vendor_payment").catch(() => {}); await p.waitForTimeout(300); }
    });

    // Daily edit-entry modal: create one entry, then open its Edit
    await page.goto(BASE + "/daily", { waitUntil: "networkidle" });
    const addBtn = page.locator('button:visible:has-text("+ Entry Add Karo")').first();
    if ((await addBtn.count()) > 0) {
      await addBtn.click();
      await page.waitForSelector('[role="dialog"] select[name="entry_type"]', { timeout: 10000 }).catch(() => {});
      await page.fill('[role="dialog"] input[name="amount"]', "100").catch(() => {});
      await page.click('[role="dialog"] button:visible:has-text("Entry Save Karo")').catch(() => {});
      await page.waitForTimeout(1500);
      await openModal(page, "/daily", "Edit", "daily-edit-entry", width, shotDir);
    }

    // Chat page: send a question, long answer must wrap
    await page.goto(BASE + "/chat", { waitUntil: "networkidle" });
    const chip = page.locator('button:visible:has-text("Total stock value")').first();
    if ((await chip.count()) > 0) {
      await chip.click();
      await page.waitForTimeout(1500);
      const o = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      check(`${width}px chat: answer wraps, no overflow`, !o);
      if (width === 360) await page.screenshot({ path: path.join(shotDir, "chat-answer.png") });
    }

    // Empty state: search with no results on parties + stock
    for (const [route, name] of [["/parties?q=zzzznothing", "parties-empty"], ["/stock?q=zzzznothing", "stock-empty"]]) {
      await page.goto(BASE + route, { waitUntil: "networkidle" });
      const o = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      check(`${width}px ${name}: empty state no overflow`, !o);
      if (width === 360) await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
    }

    await page.close();
  }
} finally {
  await browser.close();
}

console.log(`\n=== ${total - failures}/${total} modal checks passed ===`);
if (issues.length) {
  console.log("\n--- ISSUES ---");
  for (const i of issues) console.log(i);
}
fs.writeFileSync(path.join(DIR, "screenshots", "responsive", "modal-issues.txt"), issues.join("\n"));
process.exitCode = failures ? 1 : 0;
