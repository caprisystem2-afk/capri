// Reports hub (Brief section 3, module 06): the six reports, each on
// its own page with date filters and Print. All read-only — every
// figure is calculated live from the bills, payments and expenses.

import Link from "next/link";

export const dynamic = "force-dynamic";

const REPORTS = [
  {
    href: "/reports/daily-sales",
    title: "Daily Sales",
    desc: "Bills for a day or a date range — bill amount, paid and remaining, with totals.",
  },
  {
    href: "/reports/stock",
    title: "Stock Report",
    desc: "Available quantity, purchase and sale rate and stock value for every product.",
  },
  {
    href: "/reports/outstanding",
    title: "Party Outstanding",
    desc: "What every party still owes — total bills, payments received and remaining balance.",
  },
  {
    href: "/reports/payments",
    title: "Payment History",
    desc: "Every payment received in a date range, with the bill it belongs to.",
  },
  {
    href: "/reports/expenses",
    title: "Daily Expenses",
    desc: "Expenses in a date range, by category, with a total.",
  },
  {
    href: "/reports/profit-loss",
    title: "Profit & Loss",
    desc: "Sales, cost of goods sold, gross profit, expenses and net profit for a date range.",
  },
];

export default function ReportsPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Reports</h1>
      <p className="mt-1 text-sm text-gray-600">
        Every report has date filters and prints on A4. Profit is always
        calculated on sales value, not on cash received.
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {REPORTS.map((r) => (
          <Link prefetch={false}
            key={r.href}
            href={r.href}
            className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5 hover:border-[#023f30]"
          >
            <h2 className="text-lg font-bold text-[#023f30]">{r.title}</h2>
            <p className="mt-1 text-sm text-gray-600">{r.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
