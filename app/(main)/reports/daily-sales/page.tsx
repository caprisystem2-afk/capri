// Daily Sales report (Brief section 3, module 06): bills in a date
// range, with bill amount, paid and remaining per bill and totals at
// the bottom. Default range is today; the range lives in the URL so
// it can be shared or bookmarked.

import Link from "next/link";
import { getInvoices, getParties } from "@/lib/db";
import { formatRs, todayISO } from "@/lib/money";
import { orderRange, parseReportDate } from "@/lib/calc";
import {
  ReportHeader,
  filterButtonClass,
  filterFormClass,
  filterInputClass,
  filterLabelClass,
} from "../report-ui";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function DailySalesReportPage({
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

  const [invoices, parties] = await Promise.all([
    getInvoices(),
    getParties(),
  ]);
  const partyName = new Map(parties.map((p) => [p.id, p.name]));

  const shown = invoices
    .filter((i) => i.date >= from && i.date <= to)
    .sort((a, b) =>
      a.date === b.date
        ? a.created_at.localeCompare(b.created_at)
        : a.date.localeCompare(b.date),
    );
  const totalBill = shown.reduce((sum, i) => sum + i.bill_total, 0);
  const totalPaid = shown.reduce((sum, i) => sum + i.paid_amount, 0);
  const totalRemaining = shown.reduce((sum, i) => sum + i.remaining_balance, 0);

  const rangeLabel = from === to ? from : `${from} to ${to}`;

  return (
    <div>
      <ReportHeader title="Daily Sales" subtitle={`Bills from ${rangeLabel}`} />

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

      {shown.length === 0 ? (
        <p className="mt-4 rounded border border-[#cfe3d8] bg-white px-4 py-3 text-sm text-gray-700">
          No bills in this date range.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Invoice No.</th>
                <th className={thCls}>Date</th>
                <th className={thCls}>Party</th>
                <th className={thNumCls}>Bill Amount</th>
                <th className={thNumCls}>Paid</th>
                <th className={thNumCls}>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id} className={rowCls}>
                  <td className="py-2 pr-3">
                    <Link prefetch={false} href={`/sales/${i.id}`} className="text-[#023f30] underline">
                      {i.invoice_no}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{i.date}</td>
                  <td className="py-2 pr-3">{partyName.get(i.party_id) ?? "—"}</td>
                  <td className={tdNumCls}>{formatRs(i.bill_total)}</td>
                  <td className={tdNumCls}>{formatRs(i.paid_amount)}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>
                    {formatRs(i.remaining_balance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td colSpan={3} className="py-2 pr-3">
                  Total
                </td>
                <td className={tdNumCls}>{formatRs(totalBill)}</td>
                <td className={tdNumCls}>{formatRs(totalPaid)}</td>
                <td className={tdNumCls}>{formatRs(totalRemaining)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {shown.length > 0 && (
        <p className="mt-3 text-xs text-gray-500">
          The Remaining total adds each bill&apos;s remaining balance, which includes that
          party&apos;s previous balance at bill time (incl. previous balance) — it is not
          bill-minus-paid for the period.
        </p>
      )}
    </div>
  );
}
