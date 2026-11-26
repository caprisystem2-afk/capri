// Dashboard — read-only cards with large numbers, all calculated live
// from the data (Brief section 3, module 01).

import { readTable } from "@/lib/store";
import { formatRs, todayISO } from "@/lib/money";
import {
  availableStockMap,
  monthStartISO,
  rangeSummary,
  stockValue,
  todaySummary,
  totalPendingPayments,
} from "@/lib/calc";

export const dynamic = "force-dynamic";

function Card({
  title,
  big,
  sub,
}: {
  title: string;
  big: string;
  sub?: string;
}) {
  return (
    <div className="rounded border border-gray-300 bg-white p-5">
      <h2 className="text-sm font-semibold text-gray-600">{title}</h2>
      <p className="mt-2 text-3xl font-bold text-black">{big}</p>
      {sub && <p className="mt-1 text-sm text-gray-600">{sub}</p>}
    </div>
  );
}

export default async function DashboardPage() {
  const today = todayISO();
  const monthStart = monthStartISO(today);
  const [products, summary, month, pending] = await Promise.all([
    readTable("products"),
    todaySummary(today),
    rangeSummary(monthStart, today),
    totalPendingPayments(),
  ]);
  const stockMap = await availableStockMap();

  // Total Stock = sum of available quantity of ALL products (Brief
  // section 3, Dashboard: "Sum of available quantity of all
  // products"), including deactivated ones — same set as /stock and
  // the Stock Report list. A deactivated product still holds stock.
  let totalQty = 0;
  let totalValue = 0;
  for (const p of products) {
    const qty = stockMap.get(p.id) ?? 0;
    totalQty += qty;
    totalValue += stockValue(p, qty);
  }

  const hasData = products.length > 0;

  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Dashboard</h1>
      <p className="mt-1 text-sm text-gray-600">Today: {today}</p>

      {!hasData && (
        <p className="mt-4 rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
          No products added yet. Go to Stock to add your first product.
        </p>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          title="Total Stock"
          big={`${totalQty.toLocaleString("en-US")} items`}
          sub={`Stock value: ${formatRs(totalValue)}`}
        />
        <Card title="Today's Sales" big={formatRs(summary.sales)} sub="Total of bills created today" />
        <Card title="Expenses" big={formatRs(summary.expenses)} sub="Today's expenses" />
        <Card title="Pending Payments" big={formatRs(pending)} sub="Still to be received from all parties" />
      </div>

      <div className="mt-4 rounded border border-gray-300 bg-white p-5">
        <h2 className="text-base font-bold text-black">Business Summary — Today</h2>
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-sm text-gray-600">Sales</p>
            <p className="text-xl font-bold text-black">{formatRs(summary.sales)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Payments Received</p>
            <p className="text-xl font-bold text-black">{formatRs(summary.paymentsReceived)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Expenses</p>
            <p className="text-xl font-bold text-black">{formatRs(summary.expenses)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Estimated Profit</p>
            <p className="text-xl font-bold text-black">{formatRs(summary.profit)}</p>
            <p className="text-xs text-gray-500">Sales − cost of goods sold</p>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded border border-gray-300 bg-white p-5">
        <h2 className="text-base font-bold text-black">
          Business Summary — This Month ({monthStart} to {today})
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-sm text-gray-600">Sales</p>
            <p className="text-xl font-bold text-black">{formatRs(month.sales)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Payments Received</p>
            <p className="text-xl font-bold text-black">{formatRs(month.paymentsReceived)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Expenses</p>
            <p className="text-xl font-bold text-black">{formatRs(month.expenses)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Estimated Profit</p>
            <p className="text-xl font-bold text-black">{formatRs(month.profit)}</p>
            <p className="text-xs text-gray-500">Sales − cost of goods sold</p>
          </div>
        </div>
      </div>
    </div>
  );
}
