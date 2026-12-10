// Party Outstanding report (Brief section 3, module 06): what every
// party still owes — total bills, payments received and remaining
// balance. Parties that paid in advance show a credit balance.
// "Only parties with balance > 0" is on by default.

import Link from "next/link";
import { getParties } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { partyOutstandingRows } from "@/lib/calc";
import {
  ReportHeader,
  filterButtonClass,
  filterFormClass,
  filterInputClass,
  filterLabelClass,
} from "../report-ui";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function OutstandingReportPage({
  searchParams,
}: {
  searchParams: Promise<{ party?: string; only?: string | string[] }>;
}) {
  const params = await searchParams;
  const parties = await getParties();
  const partyFilter = params.party ?? "";

  // Default ON: no param on first visit means "only with balance".
  // The form sends only=0 (hidden) plus only=1 when the box is ticked.
  const onlyRaw = params.only;
  const onlyPositive =
    onlyRaw === undefined
      ? true
      : Array.isArray(onlyRaw)
        ? onlyRaw.includes("1")
        : onlyRaw === "1";

  const rows = await partyOutstandingRows();
  const shown = rows
    .filter(
      (r) =>
        (partyFilter === "" || r.party.id === partyFilter) &&
        (!onlyPositive || r.balance > 0),
    )
    .sort((a, b) => b.balance - a.balance);
  const totalBills = shown.reduce((sum, r) => sum + r.totalBills, 0);
  const totalPayments = shown.reduce((sum, r) => sum + r.paymentsReceived, 0);
  const totalBalance = shown.reduce((sum, r) => sum + r.balance, 0);

  return (
    <div>
      <ReportHeader
        title="Party Outstanding"
        subtitle="Remaining balance per party — opening balance + total bills − payments received."
      />

      <form method="get" className={filterFormClass}>
        <label className={filterLabelClass}>
          Party
          <select name="party" defaultValue={partyFilter} className={filterInputClass}>
            <option value="">All parties</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {!p.is_active ? " (deactivated)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-black">
          <input type="hidden" name="only" value="0" />
          <input type="checkbox" name="only" value="1" defaultChecked={onlyPositive} />
          Only parties with balance &gt; 0
        </label>
        <button type="submit" className={filterButtonClass}>
          Show
        </button>
        <a
          href="/api/outstanding/export"
          className={filterButtonClass}
          title="Downloads every party with balance > 0 as an Excel sheet"
        >
          Export Excel
        </a>
      </form>

      {shown.length === 0 ? (
        <p className="mt-4 rounded border border-[#cfe3d8] bg-white px-4 py-3 text-sm text-gray-700">
          No parties match this filter.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Party</th>
                <th className={thNumCls}>Total Bills</th>
                <th className={thNumCls}>Payments Received</th>
                <th className={thNumCls}>Remaining Balance</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.party.id} className={rowCls}>
                  <td className="py-2 pr-3">
                    <Link prefetch={false} href={`/parties/${r.party.id}`} className="text-[#023f30] underline">
                      {r.party.name}
                    </Link>
                  </td>
                  <td className={tdNumCls}>{formatRs(r.totalBills)}</td>
                  <td className={tdNumCls}>{formatRs(r.paymentsReceived)}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>
                    {r.balance < 0 ? `Credit ${formatRs(-r.balance)}` : formatRs(r.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td className="py-2 pr-3">Total</td>
                <td className={tdNumCls}>{formatRs(totalBills)}</td>
                <td className={tdNumCls}>{formatRs(totalPayments)}</td>
                <td className={tdNumCls}>{formatRs(totalBalance)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
