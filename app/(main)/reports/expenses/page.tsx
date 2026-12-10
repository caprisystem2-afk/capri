// Daily Expenses report (Brief section 3, module 06): the expense
// history for a date range, by category, with a total. Same query
// logic as the Expenses page history — this page is read-only and
// does not duplicate the expense entry UI.

import { getExpenseCategories, getExpenses } from "@/lib/db";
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

export default async function ExpensesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; category?: string }>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const { from, to } = orderRange(
    parseReportDate(params.from, monthStartISO(today)),
    parseReportDate(params.to, today),
  );
  const categoryFilter = params.category ?? "";

  const [categories, expenses] = await Promise.all([
    getExpenseCategories(),
    getExpenses(),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  const shown = expenses
    .filter(
      (e) =>
        e.date >= from &&
        e.date <= to &&
        (categoryFilter === "" || e.category_id === categoryFilter),
    )
    .sort((a, b) =>
      a.date === b.date
        ? b.created_at.localeCompare(a.created_at)
        : b.date.localeCompare(a.date),
    );
  const total = shown.reduce((sum, e) => sum + e.amount, 0);

  const rangeLabel = from === to ? from : `${from} to ${to}`;

  return (
    <div>
      <ReportHeader title="Daily Expenses" subtitle={`Expenses ${rangeLabel}`} />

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
          Category
          <select name="category" defaultValue={categoryFilter} className={filterInputClass}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {!c.is_active ? " (deactivated)" : ""}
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
          No expenses in this date range.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Date</th>
                <th className={thCls}>Category</th>
                <th className={thCls}>Description</th>
                <th className={thNumCls}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className={rowCls}>
                  <td className="py-2 pr-3">{e.date}</td>
                  <td className="py-2 pr-3">{categoryName.get(e.category_id) ?? "—"}</td>
                  <td className="py-2 pr-3">{e.description || "—"}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(e.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td colSpan={3} className="py-2 pr-3">
                  Total
                </td>
                <td className={tdNumCls}>{formatRs(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
