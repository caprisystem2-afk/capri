// Stock Report (Brief section 3, module 06): available quantity,
// purchase and sale rate and stock value for every product, with a
// search box. Low-stock rows are highlighted with the same rule as
// /stock (quantity at or below the product's low-stock level).

import { formatRs } from "@/lib/money";
import { stockReportRows } from "@/lib/calc";
import {
  ReportHeader,
  filterButtonClass,
  filterFormClass,
  filterInputClass,
  filterLabelClass,
} from "../report-ui";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function StockReportPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim().toLowerCase();

  const rows = await stockReportRows();
  const shown = rows
    .filter(
      (r) =>
        query === "" ||
        r.product.name.toLowerCase().includes(query) ||
        r.product.code.toLowerCase().includes(query),
    )
    .sort((a, b) => a.product.name.localeCompare(b.product.name));
  const totalValue = shown.reduce((sum, r) => sum + r.value, 0);

  return (
    <div>
      <ReportHeader
        title="Stock Report"
        subtitle="Available stock and its value at purchase rate."
      />

      <form method="get" className={filterFormClass}>
        <label className={filterLabelClass}>
          Product
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search by name or code"
            className={filterInputClass}
          />
        </label>
        <button type="submit" className={filterButtonClass}>
          Search
        </button>
      </form>

      {shown.length === 0 ? (
        <p className="mt-4 rounded border border-[#dbeafe] bg-white px-4 py-3 text-sm text-gray-700">
          {query === "" ? "No products yet." : "No products match this search."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#dbeafe] bg-white p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Product</th>
                <th className={thCls}>Unit</th>
                <th className={thNumCls}>Available Qty</th>
                <th className={thNumCls}>Purchase Rate</th>
                <th className={thNumCls}>Sale Rate</th>
                <th className={thNumCls}>Stock Value</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr
                  key={r.product.id}
                  className={`${rowCls} ${r.low ? "bg-red-50 hover:bg-red-50" : ""} ${!r.product.is_active ? "opacity-60" : ""}`}
                >
                  <td className="py-2 pr-3">
                    {r.product.name}
                    {r.product.code ? ` (${r.product.code})` : ""}
                    {r.low && <span className="ml-2 text-red-700">Low stock</span>}
                    {!r.product.is_active && (
                      <span className="ml-2 text-gray-500">(deactivated)</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{r.product.unit}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>
                    {r.qty.toLocaleString("en-US")}
                  </td>
                  <td className={tdNumCls}>{formatRs(r.product.purchase_rate)}</td>
                  <td className={tdNumCls}>{formatRs(r.product.sale_rate)}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(r.value)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td colSpan={5} className="py-2 pr-3">
                  Total Stock Value
                </td>
                <td className={tdNumCls}>{formatRs(totalValue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
