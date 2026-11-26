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
        <p className="mt-4 rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
          {query === "" ? "No products yet." : "No products match this search."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-gray-300 bg-white p-5">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-300 text-left">
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2 pr-3">Available Qty</th>
                <th className="py-2 pr-3">Purchase Rate</th>
                <th className="py-2 pr-3">Sale Rate</th>
                <th className="py-2 pr-3">Stock Value</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr
                  key={r.product.id}
                  className={`border-b border-gray-200 ${r.low ? "bg-red-50" : ""} ${!r.product.is_active ? "opacity-60" : ""}`}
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
                  <td className="py-2 pr-3 font-semibold text-black">
                    {r.qty.toLocaleString("en-US")}
                  </td>
                  <td className="py-2 pr-3">{formatRs(r.product.purchase_rate)}</td>
                  <td className="py-2 pr-3">{formatRs(r.product.sale_rate)}</td>
                  <td className="py-2 pr-3 font-semibold text-black">{formatRs(r.value)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold text-black">
                <td colSpan={5} className="py-2 pr-3">
                  Total Stock Value
                </td>
                <td className="py-2 pr-3">{formatRs(totalValue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
