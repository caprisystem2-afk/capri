// Payment History report (Brief section 3, module 06): every payment
// received in a date range, with the bill it belongs to (if any) and
// remarks. Bill payments and standalone "Receive Payment" entries both
// appear here, each once. Default range is this month so far.

import Link from "next/link";
import { getInvoices, getParties, getPayments } from "@/lib/db";
import { formatRs, todayISO } from "@/lib/money";
import { monthStartISO, orderRange, parseReportDate } from "@/lib/calc";
import {
  ReportHeader,
  filterButtonClass,
  filterFormClass,
  filterInputClass,
  filterLabelClass,
} from "../report-ui";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function PaymentsReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; party?: string }>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const { from, to } = orderRange(
    parseReportDate(params.from, monthStartISO(today)),
    parseReportDate(params.to, today),
  );
  const partyFilter = params.party ?? "";

  const [payments, parties, invoices] = await Promise.all([
    getPayments(),
    getParties(),
    getInvoices(),
  ]);
  const partyName = new Map(parties.map((p) => [p.id, p.name]));
  const invoiceNo = new Map(invoices.map((i) => [i.id, i.invoice_no]));

  const shown = payments
    .filter(
      (p) =>
        p.date >= from &&
        p.date <= to &&
        (partyFilter === "" || p.party_id === partyFilter),
    )
    .sort((a, b) =>
      a.date === b.date
        ? b.created_at.localeCompare(a.created_at)
        : b.date.localeCompare(a.date),
    );
  const total = shown.reduce((sum, p) => sum + p.amount, 0);

  const rangeLabel = from === to ? from : `${from} to ${to}`;

  return (
    <div>
      <ReportHeader title="Payment History" subtitle={`Payments received ${rangeLabel}`} />

      <form method="get" className={filterFormClass}>
        <label className={filterLabelClass}>
          From
          <input type="date" name="from" defaultValue={from} className={filterInputClass} />
        </label>
        <label className={filterLabelClass}>
          To
          <input type="date" name="to" defaultValue={to} className={filterInputClass} />
        </label>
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
        <button type="submit" className={filterButtonClass}>
          Show
        </button>
      </form>

      {shown.length === 0 ? (
        <p className="mt-4 rounded border border-[#cfe3d8] bg-white px-4 py-3 text-sm text-gray-700">
          No payments in this date range.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Date</th>
                <th className={thCls}>Party</th>
                <th className={thNumCls}>Amount</th>
                <th className={thCls}>Linked Invoice</th>
                <th className={thCls}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className={rowCls}>
                  <td className="py-2 pr-3">{p.date}</td>
                  <td className="py-2 pr-3">{partyName.get(p.party_id) ?? "—"}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(p.amount)}</td>
                  <td className="py-2 pr-3">
                    {p.invoice_id && invoiceNo.get(p.invoice_id) ? (
                      <Link prefetch={false}
                        href={`/sales/${p.invoice_id}`}
                        className="text-[#023f30] underline"
                      >
                        {invoiceNo.get(p.invoice_id)}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 pr-3">{p.remarks || "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td colSpan={2} className="py-2 pr-3">
                  Total
                </td>
                <td className={tdNumCls}>{formatRs(total)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
