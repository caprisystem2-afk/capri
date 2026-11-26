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

## Later phases

- Phase 2: Parties & Billing (party management, invoices, automatic stock
  deduction, print bill)
- Phase 3: Payments & Expenses (party ledger, receive payment, expense entry)
- Phase 4: Dashboard & Reports (six reports, Profit & Loss)
- Phase 5: Testing & Handover (worked §4.1 scenario, backup/restore, user guide)
