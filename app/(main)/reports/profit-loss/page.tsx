// Profit & Loss report (Brief section 3, module 06 and section 4):
//   Total sales − Cost of goods sold = Gross profit
//   Gross profit − Total expenses = Net profit
// COGS is sold quantity × purchase_rate_at_sale stored on each invoice
// item, so later rate changes never rewrite old profit. Profit is on
// SALES VALUE, not cash received — payments received are shown only as
// an informational line below. Default range is today; zero figures
// still show as Rs. 0 rows, never an empty page.

import { formatRs, todayISO } from "@/lib/money";
import { orderRange, parseReportDate, profitLoss } from "@/lib/calc";
import {
  ReportHeader,
  filterButtonClass,
  filterFormClass,
  filterInputClass,
  filterLabelClass,
} from "../report-ui";
import { rowCls, tableCls, tdNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function ProfitLossReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const { from, to } = orderRange(
    parseReportDate(params.from, today),
    parseReportDate(params.to, today),
  );

  const pl = await profitLoss(from, to);
  const rangeLabel = from === to ? from : `${from} to ${to}`;
  // Vendor payments in this period. Contract with the backend:
  // profitLoss() exposes `vendorPayments` and subtracts it in net
  // — vendor payments count as an expense, the same decision as in
  // Smart View. Until that lands the line reads Rs. 0.
  const vendorPayments =
    (pl as { vendorPayments?: number }).vendorPayments ?? 0;

  const rows: { label: string; amount: number; bold?: boolean; note?: string }[] = [
    { label: "Total Sales", amount: pl.sales, note: "Sum of bill totals in this period" },
    {
      label: "Cost of Goods Sold",
      amount: -pl.cogs,
      note: "Sold quantity × purchase rate at the time of sale",
    },
    { label: "Gross Profit", amount: pl.gross, bold: true },
    { label: "Total Expenses", amount: -pl.expenses, note: "All expenses in this period" },
    {
      label: "Vendor payments",
      amount: -vendorPayments,
      note: "Paid to vendors in this period",
    },
    { label: "Net Profit", amount: pl.net, bold: true },
  ];

  return (
    <div>
      <ReportHeader title="Profit & Loss" subtitle={`For ${rangeLabel}`} />

      <form method="get" className={filterFormClass}>
        <label className={filterLabelClass}>
          From
          <input type="date" name="from" defaultValue={from} className={filterInputClass} />
        </label>
        <label className={filterLabelClass}>
          To
          <input type="date" name="to" defaultValue={to} className={filterInputClass} />
        </label>
        <button type="submit" className={filterButtonClass}>
          Show
        </button>
      </form>

      <div className="mt-4 max-w-2xl overflow-x-auto rounded border border-[#cfe3d8] bg-white p-5">
        <table className={tableCls}>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.label}
                className={`${rowCls} ${r.bold ? "font-bold text-black" : ""}`}
              >
                <td className="py-2 pr-3">
                  {r.label}
                  {r.note && (
                    <span className="block text-xs font-normal text-gray-500">{r.note}</span>
                  )}
                </td>
                <td className={tdNumCls}>
                  {r.amount < 0 ? `(${formatRs(-r.amount)})` : formatRs(r.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 border-t border-gray-200 pt-3 text-sm text-gray-600">
          Payments received in this period:{" "}
          <span className="font-semibold text-black">{formatRs(pl.paymentsReceived)}</span>
          <span className="block text-xs text-gray-500">
            Cash received is shown for information only — profit is calculated on sales value,
            not on cash received, so unpaid bills still count as sales.
          </span>
        </p>
      </div>
    </div>
  );
}
