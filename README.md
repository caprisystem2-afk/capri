# Simple Trading & Stock Management Software

Web app built from the Tricky Tech Developer Brief v1.0 (2026-11-19).
Six modules: Dashboard, Stock, Sales & Billing, Parties, Expenses, Reports.

## Phase 1 — Foundation (done)

- Project setup (Next.js 16 App Router + TypeScript + Tailwind CSS)
- Local JSON file store under `data/` — no database, no Supabase
- Single-admin login, httpOnly cookie session (24h)
- Dashboard with live cards
- Stock module: Add Product, Stock In, Available Stock, Stock History,
  Stock Adjustment, edit / deactivate products

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000 — you will be sent to `/login`.

## Login (demo admin)

- Email: `admin@demo.local`
- Password: `demo1234`

Change them with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment
variables. This demo login is for local use only — set a real password
before putting the app on a shared server.

## Money

Money is stored as **integer paisa** in every JSON file (Rs. 150 = 15000),
so there are no floating-point rounding errors. Display uses `Rs.` with
thousand separators (`lib/money.ts` → `formatRs`).

## Data files (`data/`)

| File | Contents |
| --- | --- |
| `products.json` | Products: name, unit, purchase/sale rate (paisa), opening stock, code, low-stock level, is_active |
| `stock_movements.json` | Every stock change: opening / in / sale / adjustment, qty in/out, rate, reference |
| `parties.json` | Parties (Phase 2) |
| `invoices.json` / `invoice_items.json` | Bills and bill lines (Phase 2) |
| `payments.json` | Payments received (Phase 2/3) |
| `expense_categories.json` | Seeded: Rent, Electricity, Salaries, Transport, Tea / Misc |
| `expenses.json` | Daily expenses (Phase 3) |
| `settings.json` | Business name, address, phone, invoice prefix |
| `sessions.json` | Login sessions — never committed (git-ignored) |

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

- Receive Payment: standalone payments on the party page and at
  `/payments/new`; they reduce the party balance and appear in the
  Party Ledger. Over-payment is allowed and shows as a credit balance.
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
  never reused. There is no automatic daily backup in this local-first
  build.

## Later phases

- Phase 4: Dashboard & Reports (six reports, Profit & Loss)
- Phase 5: Testing & Handover (worked §4.1 scenario, user guide)
