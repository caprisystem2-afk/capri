# Simple Trading & Stock Management Software

Web app built from the Tricky Tech Developer Brief v1.0 (2026-11-19).
Six modules: Dashboard, Stock, Sales & Billing, Parties, Expenses, Reports.

## Phase 1 — Foundation (done)

- Project setup (Next.js 16 App Router + TypeScript + Tailwind CSS)
- Supabase (Postgres) database — all data lives in Supabase tables,
  read through typed helpers in `lib/db.ts`
- Single-owner login through Supabase Auth (see Setup below)
- Dashboard with live cards
- Stock module: Add Product, Stock In, Available Stock, Stock History,
  Stock Adjustment, edit / deactivate products

## Setup (Supabase) — do once

1. Create a Supabase project at https://supabase.com (or use an
   existing one).
2. In the Supabase dashboard, open the SQL Editor and run the whole
   file `~/workspace/your_files/capri-supabase-setup.sql`. It creates
   the tables, the `process_bill` / `reverse_bill` functions, the RLS
   org-isolation policies and the seed data (one organization, the
   settings row, and the five expense categories). It is safe to
   re-run.
3. Create the owner login in the Supabase dashboard:
   Authentication -> Users -> Add user, with an email and a password.
4. Link that login to the organization. In the SQL Editor, run:

```sql
INSERT INTO public.profiles (id, organization_id, full_name, email, role)
VALUES ('<USER UID>', '00000000-0000-0000-0000-000000000001', 'Owner', '<EMAIL>', 'owner')
ON CONFLICT (id) DO UPDATE SET organization_id = excluded.organization_id, role = 'owner';
```

   Paste the User UID from Authentication -> Users, and the same email
   used in step 3.
5. Set three environment variables — in `.env.local` for local runs,
   in the Vercel project settings on deploy (copy `.env.example` to
   `.env.local` and fill in the values):

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

   The app code reads only the first two; the service-role key is
   used by the setup file's grants and for admin tasks. Never put
   real values in the repo and never commit `.env.local`.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000 — you will be sent to `/login`.

## Login

Sign in with the owner login created in step 3 of the Setup above
(Supabase Auth). There is no demo login and no admin password in the
code or in environment variables — the Supabase Auth owner account is
the only admin.

## Money

Money is stored as **integer paisa** in the database (Rs. 150 = 15000),
so there are no floating-point rounding errors. Display uses `Rs.` with
thousand separators (`lib/money.ts` → `formatRs`).

## Data (Supabase tables)

| Table | Contents |
| --- | --- |
| `products` | Products: name, unit, purchase/sale rate (paisa), opening stock, code, low-stock level, is_active |
| `stock_movements` | Every stock change: opening / in / sale / adjustment, qty in/out, rate, reference |
| `parties` | Parties (Phase 2) |
| `invoices` / `invoice_items` | Bills and bill lines (Phase 2) |
| `payments` | Payments received (Phase 2/3) |
| `expense_categories` | Seeded: Rent, Electricity, Salaries, Transport, Tea / Misc |
| `expenses` | Daily expenses (Phase 3) |
| `settings` | One row per organization: business name, address, phone, invoice prefix, `last_invoice_no` |

Every row also carries `organization_id` (RLS scopes all reads and
writes to the signed-in owner's organization) and `created_at`.
Sign-in sessions live in Supabase Auth, not in a data table.

Available stock is always derived: opening + stock in − sold ± adjustments,
read from `stock_movements`. Nothing writes over the available quantity
directly.

## Formulas (Brief §4)

- Line total = quantity × rate
- Party balance = opening balance + total bills − total payments
- Available stock = opening stock + Stock In − sold quantity (± adjustments)
- Stock value = available quantity × purchase rate
- COGS = sold quantity × purchase rate at sale
- Gross profit = sales − COGS; net profit = gross profit − expenses

## Phase 3 — Payments & Expenses (done)

- Receive Payment: standalone payments from the Receive Payment modal
  on the Parties list and on a party's page; they reduce the party
  balance and appear in the Party Ledger. Over-payment is allowed and
  shows as a credit balance.
  Standalone payments can be deleted (with confirmation); a payment
  made on a bill can only go away by deleting the whole bill.
- Expenses: add by category, history with date-range and category
  filters and a total, daily summary grouped by category, edit /
  delete, and category management (add / rename / deactivate /
  reactivate — never deleted, so old expenses keep their category).
- Settings: business name, address, phone and invoice prefix, used on
  printed bills and in new bill numbers.
- Backup & Restore (manual only): Settings → Download Backup saves one
  JSON file with all nine data tables, the format version and the
  export date; Restore validates the whole file first and only then
  replaces all data, including `last_invoice_no`, so bill numbers are
  never reused. There is no automatic daily backup.

## Phase 4 — Dashboard & Reports (done)

- Reports hub at `/reports` with six read-only reports, each with
  filters in the URL (shareable/bookmarkable) and a Print button
  (A4, sidebar/top bar/forms/buttons hidden when printing):
  Daily Sales, Stock Report (low-stock highlight, same rule as
  /stock), Party Outstanding ("Only parties with balance > 0",
  on by default; advance payments shown as "Credit Rs. X"),
  Payment History, Daily Expenses, Profit & Loss.
- Profit & Loss: sales − COGS = gross, gross − expenses = net.
  COGS is sold qty × `purchase_rate_at_sale` stored on each invoice
  item, so later rate changes never rewrite old profit. Profit is
  on sales value, not cash received — payments received are shown
  as an informational line only.
- Dashboard: month-to-date Business Summary added next to the
  Today summary (same four figures, 1st of the month to today).
  Cards verified against the data and left as they are.
- Report math lives in `lib/calc.ts` (`profitLoss`,
  `rangeSummary`, `stockReportRows`, `partyOutstandingRows`).

## Phase 5 — Testing & Handover (done 2026-11-26)

- Worked §4.1 scenario replayed end-to-end in a real browser
  (`tests/section-4-1-replay.mjs`, Playwright): **38/38 checks pass** —
  party 20,000 → stock 100 → bill 15,000 / paid 10,000 / total 35,000 /
  remaining 25,000 → stock 0 with a Sale entry → ledger Opening /
  Bill / Payment / 25,000 → expense 1,000 → P&L 15,000 / 12,000 /
  3,000 / 1,000 / 2,000.
- Guard rails (`tests/guard-rails.mjs`, all pass): over-sell is blocked
  with a warning and nothing saves; deleting a bill restores stock and
  balance; invoice numbers are never reused (deleted INV-0001 → next
  bill is INV-0002); standalone payments reduce the balance;
  over-payment shows as Credit.
- Screenshot sweep (`tests/screenshot-sweep.mjs`): all 18 routes at
  desktop 1280×900 and mobile 390×844 (36 screenshots in
  `tests/screenshots/`), zero horizontal overflow after the responsive
  nav fix below; print PDFs (`tests/prints/`) contain the bill/report
  with no sidebar; backup/restore verified end-to-end (marker product
  removed by restore, §4.1 data intact).
- Extra checks (`tests/extra-checks.mjs`, all pass): editing product
  rates never rewrites a saved bill or its P&L; report date/category
  filters work; every route returns 200.
- Fixes in this phase: dashboard Total Stock now counts ALL products
  (guide §3: "sum of available quantity of all products", including
  deactivated ones); Daily Sales remaining total is labelled "(incl.
  previous balance)"; the sidebar stacks as a top bar on narrow
  screens so no page overflows horizontally on mobile; the Receive
  Payment form now shows which party the payment is for when there is
  only one active party.
- Run the checks yourself (production server on port 3100 first):
  `node tests/section-4-1-replay.mjs`, `node tests/screenshot-sweep.mjs`,
  `node tests/guard-rails.mjs`, `node tests/extra-checks.mjs`.
  The scripts use the Playwright install already on this machine and
  import nothing from the app except over HTTP. They create test data —
  restore the pristine backup afterwards with
  `node tests/restore-backup.mjs tests/backups/pristine-backup-2026-11-26.json`
  and log all sessions out with `node tests/logout-all-sessions.mjs`.
  `tests/backups/` keeps the pristine backup and the §4.1 backup used
  by the guard/extra scripts.

## Backup & restore (how-to)

- **Download a backup:** Settings → Download Backup (or
  `GET /api/backup` while logged in). One JSON file with all nine data
  tables, the format version and the export date.
- **Restore:** Settings → choose the backup file → Restore Backup
  (asks for confirmation first). The whole file is validated before
  anything is written, so a bad file changes nothing. Restoring
  replaces ALL data, including `last_invoice_no`, so bill numbers are
  never reused. Supabase sessions are not part of a backup — restoring
  never logs you out. There is no automatic daily backup: download one
  whenever the data matters (e.g. at the end of each working day) and
  keep the file somewhere safe, not only on this machine.

## Known limitations

- The local JSON store is gone — all data lives in Supabase
  (Postgres); there is no local copy of the data on the app machine.
- Bill atomicity is fixed: a whole bill (invoice + items + stock
  movements + payment) is written by the `process_bill` Postgres
  function in one transaction, so a crash mid-bill cannot leave a
  half-saved bill. Deleting a bill is likewise one transaction
  (`reverse_bill`).
- Single admin is now the Supabase Auth owner account (see Setup
  above) — no demo login, no admin password in code or env vars.
- Backup is manual only: there is no automatic daily backup, so
  download one whenever the data matters.

## Still pending (not built)

- Git repos exist now (private `muhammad-araf/trading-stock-software`
  + public `caprisystem2-afk/capri`, both at `6a7bc40`); the migration
  commits are local until the owner says push.
- No deployment — the app runs locally (`npm run dev` / `npm start`);
  pick a host (e.g. Vercel) when the owner says so. The data lives in
  Supabase, so a move only needs the same three env vars pointed at
  the same project; keep the service-role key out of the repo and out
  of the browser.

## Later phases

- Phase 5: Testing & Handover (worked §4.1 scenario, user guide)
