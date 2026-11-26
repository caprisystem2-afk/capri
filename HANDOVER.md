# Handover — Simple Trading & Stock Management Software

> Migration note (2026-11-26): this app now runs on Supabase (cloud) —
> see README, "Setup (Supabase)". The notes below describe the
> original local-JSON build (Phase 5); the §4.1/§9 evidence was
> produced against that build, and the demo login mentioned below no
> longer exists.
>
> Modal pass (2026-11-27): the add/edit forms that used to sit as inline
> sections on their pages now open in the shared Modal
> (components/modal.tsx, with a focus trap and focus return on close):
> New Bill on /sales; Add / Edit Product, Stock In and Adjust Stock on
> /stock; Add / Edit Party and Receive Payment on /parties and the party
> detail page; Add / Edit Expense and Add / Rename Category on
> /expenses. /sales/new and /payments/new are redirect stubs to /sales
> and /parties, so old bookmarks keep working. The four Playwright
> scripts were updated to open the modals first
> (tests/section-4-1-replay.mjs, guard-rails.mjs, screenshot-sweep.mjs,
> extra-checks.mjs — the sweep now shoots the two modals instead of the
> removed routes, still 36 screenshots). Reports tables and the invoice
> items table now use the shared table styles from
> components/table-styles.ts.

Built from the Tricky Tech Developer Brief v1.0 (2026-11-19). Six modules,
web app, single admin, local-first: the whole database is JSON files under
`data/`. No database server, no Supabase, no tax/discount (out of scope
per the brief).

## What was built, per module

| # | Module | What is there |
| --- | --- | --- |
| 01 | Dashboard | Total Stock (qty + value at purchase rate, ALL products), Today's Sales, Expenses, Pending Payments, Business Summary for Today and for This Month. Read-only, all figures calculated live. |
| 02 | Stock | Add Product (name, unit, purchase/sale rate, opening stock, code, low-stock level), Stock In, Stock Adjustment (with reason), Available Stock with search + low-stock highlight, Stock History (Opening / Stock In / Sale / Adjustment with running balance), edit / deactivate / reactivate products. Available stock is always derived from `stock_movements` — nothing writes over it directly. |
| 03 | Sales & Billing | New Bill with auto invoice number (INV-0001, …), party search + quick add, product rows with available-stock warnings, live Previous / New Bill / Total / Paid / Remaining block, Save and Save & Print. Saving deducts stock, writes the ledger entries and the payment (if paid > 0) — validated first, so a failed bill writes nothing. Bill view prints A4 cleanly. Admin bill delete reverses stock and the linked payment; the invoice number is never reused. |
| 04 | Parties | Add/edit parties with opening (previous) balance, party list with totals + search, Receive Payment (standalone, or on a party page), Party Ledger derived from opening + bills + payments with running balance, over-payment shown as Credit. |
| 05 | Expenses | Add by category, history with date-range + category filters and a total, daily summary grouped by category, edit/delete, category management (add / rename / deactivate / reactivate — never deleted, so old expenses keep their category). Seeded categories: Rent, Electricity, Salaries, Transport, Tea / Misc. |
| 06 | Reports | Six read-only reports, each with filters in the URL (shareable) and a Print button: Daily Sales, Stock Report, Party Outstanding, Payment History, Daily Expenses, Profit & Loss. P&L is sales − COGS = gross, gross − expenses = net; COGS uses the purchase rate stored on each sale, so later rate changes never rewrite old profit. |

Money is stored as **integer paisa** everywhere (Rs. 150 = 15000), so there
is no floating-point rounding. Display is `Rs.` with thousand separators.

## How to run it

```bash
npm install
npm run dev        # http://localhost:3000 (or: npm run build && npm start)
```

Login is the Supabase Auth owner account (see README — Setup
(Supabase)). The app starts empty: default
settings + the five seeded expense categories, no parties, products, bills,
payments or expenses.

## Verification evidence (Phase 5, 2026-11-26, live app on port 3100)

- **§4.1 worked scenario** — `tests/section-4-1-replay.mjs`, Playwright in a
  real Chromium, driving only the UI: **38/38 checks pass**. Ali Traders
  opening 20,000 → Item A stock-in 100 @ 120/150 → bill 15,000, paid 10,000,
  total 35,000, remaining 25,000 → stock 0 with a Sale entry → ledger
  Opening 20,000 / Bill +15,000 / Payment −10,000 / balance 25,000 →
  Transport expense 1,000 on the dashboard → P&L sales 15,000, COGS 12,000,
  gross 3,000, expenses 1,000, net 2,000.
- **Guard rails** — `tests/guard-rails.mjs`, all pass: over-sell blocked with
  "Only 0 pcs available" and Save disabled, nothing saved; deleting INV-0001
  returns stock to 100 and balance to 20,000; the next bill is INV-0002
  (numbers never reused); standalone payment of 500 reduces the balance;
  over-payment of 25,000 shows as Credit Rs. 4,000; deleting the second bill
  reverses it (balance Credit Rs. 5,500 from the two standalone payments).
- **Screenshot sweep** — `tests/screenshot-sweep.mjs`: all 18 routes at
  desktop 1280×900 and mobile 390×844 — 36 screenshots in
  `tests/screenshots/<desktop|mobile>/`, zero horizontal overflow.
- **Print** — `tests/prints/invoice.pdf` and `profit-loss.pdf` (A4 via
  Playwright): the bill shows SALES INVOICE, INV-0001, items and the balance
  block; the P&L shows sales 15,000 / COGS (12,000) / gross 3,000 /
  expenses (1,000) / net 2,000. Neither PDF contains any sidebar, top bar
  or button — the print CSS hides them (`app/globals.css`).
- **Backup / restore** — verified end-to-end in the sweep: export, create a
  marker product, restore the backup taken seconds before, marker gone,
  §4.1 data intact.
- **Extra checks** — `tests/extra-checks.mjs`, all pass: editing product
  rates (150→200, 120→130) leaves the saved bill at Rs. 150 / Rs. 15,000
  and P&L COGS at 12,000; Daily Sales and Expenses filters work; every
  route returns 200.
- **Static** — `npx tsc --noEmit` and `npm run build` clean (re-run after
  cleanup, see below).
- **§9 Acceptance Checklist** — all 14 items verified (see below).

Re-run any check with the production server on port 3100:
`node tests/section-4-1-replay.mjs`, `node tests/screenshot-sweep.mjs`,
`node tests/guard-rails.mjs`, `node tests/extra-checks.mjs`. They create
test data; afterwards restore the pristine backup
(`node tests/restore-backup.mjs tests/backups/pristine-backup-2026-11-26.json`)
and log out all test sessions (`node tests/logout-all-sessions.mjs`).

### §9 Acceptance Checklist — status

| # | Check | Status |
| --- | --- | --- |
| 1 | Products can be added and edited; rates are saved | ✅ pass — replay step 2 + extra E1 |
| 2 | Stock In increases available stock and writes a Stock History entry | ✅ pass — replay step 2 |
| 3 | Creating a bill deducts stock automatically | ✅ pass — replay steps 3–4 |
| 4 | Bill shows previous balance, new bill, total balance, paid and remaining correctly | ✅ pass — replay step 3 (20,000 / 15,000 / 35,000 / 10,000 / 25,000) |
| 5 | The Rs. 20,000 / 15,000 / 10,000 / 25,000 example produces exactly the expected numbers | ✅ pass — replay 38/38 |
| 6 | Bill prints cleanly | ✅ pass — `tests/prints/invoice.pdf`, no sidebar/buttons |
| 7 | Party ledger matches bills and payments, with correct running balance | ✅ pass — replay step 5 |
| 8 | Standalone payments reduce the party's remaining balance | ✅ pass — guard G4 (500 → 21,000) |
| 9 | Expenses can be added by category and viewed by date | ✅ pass — replay step 6 + extra E3 |
| 10 | Dashboard figures match the underlying data | ✅ pass — replay step 6 (sales 15,000, expenses 1,000, pending 25,000, stock 0) |
| 11 | All six reports open, filter by date and print | ✅ pass — sweep (all six render) + extra E2/E4; print verified via P&L PDF |
| 12 | Profit & Loss matches the formulas in section 4 | ✅ pass — replay step 7 + extra E1 |
| 13 | Saving a bill is all-or-nothing (no partial saves) | ✅ pass — over-sell refused before any write (guard G1); all validation runs before any table write (`app/actions/invoices.ts`) |
| 14 | Backup and restore work | ✅ pass — sweep backup/restore end-to-end |

## Backup / restore procedure

1. **Download:** Settings → Download Backup (or `GET /api/backup` while
   logged in). One JSON file with all nine data tables, format version and
   export date. Save it somewhere safe, not only on this machine.
2. **Restore:** Settings → choose the backup file → Restore Backup. It asks
   for confirmation, validates the whole file first, and only then replaces
   all data — a bad file changes nothing. Restoring replaces everything,
   including `last_invoice_no`, so bill numbers are never reused. Sessions
   are not part of a backup, so restoring never logs you out.
3. **Routine:** there is no automatic daily backup in this build. Download
   one at the end of each working day (or whenever the data matters).

## Known limitations

- **Local-first JSON store.** Data lives in `data/*.json` on the machine
  running the app. It is not a database server: no multi-user access, no
  remote access, and moving the app means moving (and backing up) those
  files. A Supabase/database migration is a separate decision, not a fix.
- **Single admin.** One login for the whole app (the Supabase Auth
  owner account); there are no roles or per-user permissions.
- **No automatic daily backup.** Backups are manual only (see above).
- **Bill writes are atomic per file, not across files.** A bill is
  validated fully before anything is written, and each table file is
  written atomically (temp file + rename), but the invoice, its items,
  the stock movements and the payment are four separate file writes. A
  crash mid-save could theoretically leave a partial bill (e.g. an
  invoice without its stock movements). Validation failures write
  nothing. A real database transaction would remove this edge case.
- **Mobile layout.** The sidebar stacks as a top bar below the `md`
  breakpoint; tables scroll horizontally inside their cards on narrow
  screens (by design, so no page ever overflows).
- **Daily Sales "Remaining" total.** It adds each bill's remaining balance,
  which includes that party's previous balance at bill time — the page now
  says so under the table ("incl. previous balance"). It is not
  bill-minus-paid for the period.
- **No Excel export, no thermal receipt.** Reports print to A4/PDF from the
  browser; the brief lists Excel export as recommended, not required.

## Files to know

- `tests/section-4-1-replay.mjs` — §4.1 replay (38 checks)
- `tests/guard-rails.mjs` — over-sell / delete / reuse / payment guards
- `tests/extra-checks.mjs` — rate-change, filters, all-routes-200
- `tests/screenshot-sweep.mjs` — 18 routes × desktop + mobile + print + backup/restore
- `tests/restore-backup.mjs` / `tests/logout-all-sessions.mjs` — cleanup helpers
- `tests/screenshots/` — 36 screenshots; `tests/prints/` — invoice + P&L PDFs
- `tests/backups/` — pristine (empty) backup + the §4.1 backup used by the guard/extra scripts
- `lib/calc.ts` — all formulas (party balance, ledger, P&L, stock); `lib/money.ts` — paisa helpers
