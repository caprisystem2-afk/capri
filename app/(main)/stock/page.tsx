// Stock page (Brief section 3, module 02): Add Product, Stock In,
// Stock Adjustment, Available Stock, Stock History, product edit /
// deactivate. All figures are derived live from stock_movements.

import { getProducts, getStockMovements } from "@/lib/db";
import { SubmitButton } from "@/components/submit-button";
import { availableStockMap } from "@/lib/calc";
import { deactivateProductAction, reactivateProductAction } from "@/app/actions/products";
import { AddProductModal, AdjustStockModal, EditProductModal, ImportExcelModal, StockInModal , EditMovementModal, DeleteMovementButton } from "./forms";
import { btnSecondary, btnSecondarySm } from "@/components/form-styles";
import {
  cardCls,
  cardLabelCls,
  cardListCls,
  cardRowCls,
  cardTitleCls,
  cardValueCls,
  headRowCls,
  rowCls,
  tableCls,
  tableWrapCls,
  tdNumCls,
  thCls,
  thNumCls,
} from "@/components/table-styles";
import type { MovementType } from "@/lib/types";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<MovementType, string> = {
  opening: "Opening",
  in: "Stock In",
  sale: "Sale",
  adjustment: "Adjustment",
};

function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-black">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; msg?: string }>;
}) {
  const { q, msg } = await searchParams;
  const query = (q ?? "").trim().toLowerCase();

  const [products, movements] = await Promise.all([
    getProducts(),
    getStockMovements(),
  ]);
  const stockMap = await availableStockMap();
  const activeProducts = products.filter((p) => p.is_active);

  // Available Stock: search by product name or code.
  const shown = products.filter(
    (p) =>
      query === "" ||
      p.name.toLowerCase().includes(query) ||
      p.code.toLowerCase().includes(query),
  );

  // Stock History: oldest first, running balance per product.
  const history = [...movements].sort((a, b) =>
    a.date === b.date
      ? a.created_at.localeCompare(b.created_at)
      : a.date.localeCompare(b.date),
  );
  const running = new Map<string, number>();
  const historyRows = history.map((m) => {
    const bal = (running.get(m.product_id) ?? 0) + m.qty_in - m.qty_out;
    running.set(m.product_id, bal);
    return { ...m, balance: bal };
  });
  const productName = (id: string) =>
    products.find((p) => p.id === id)?.name ?? "Unknown product";
  const productUnit = (id: string) =>
    products.find((p) => p.id === id)?.unit ?? "";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Stock</h1>
        <div className="flex flex-wrap gap-2">
          <AddProductModal />
          <a
            href="/api/stock/sheet"
            className={btnSecondary}
            title="Downloads the stock sheet: every product with its available quantity"
          >
            Stock Sheet
          </a>
          <a href="/api/stock/export" className={btnSecondary}>
            Export Excel
          </a>
          <ImportExcelModal />
          {activeProducts.length > 0 && (
            <>
              <StockInModal products={activeProducts} />
              <AdjustStockModal products={activeProducts} />
            </>
          )}
        </div>
      </div>

      <Section title="Available Stock">
        <form method="get" className="mt-3 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search product…"
            className="min-w-0 flex-1 rounded border border-gray-300 px-3 py-2 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]"
          />
          <button
            type="submit"
            className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]"
          >
            Search
          </button>
        </form>
        {shown.length === 0 ? (
          <div className="mt-3">
            <p className="text-sm text-gray-600">
              {products.length === 0
                ? "No products yet."
                : "No products match this search."}
            </p>
            {products.length === 0 && (
              <div className="mt-3">
                <AddProductModal />
              </div>
            )}
          </div>
        ) : (
          <>
          <div className={cardListCls}>
            {shown.map((p) => {
              const qty = stockMap.get(p.id) ?? 0;
              const low = p.low_stock_level !== null && qty <= p.low_stock_level;
              return (
                <div
                  key={p.id}
                  className={`${cardCls} ${low ? "bg-red-50" : ""} ${!p.is_active ? "opacity-60" : ""}`}
                >
                  <p className={cardTitleCls}>
                    {p.name}
                    {p.code ? ` (${p.code})` : ""}
                    {low ? <span className="ml-2 text-sm text-red-700">Low stock</span> : ""}
                    {!p.is_active ? <span className="ml-2 text-sm text-gray-500">Deactivated</span> : ""}
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Unit</span>
                    <span className={cardValueCls}>{p.unit}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Available Qty</span>
                    <span className={cardValueCls}>{qty.toLocaleString("en-US")}</span>
                  </p>
                </div>
              );
            })}
            <p className="px-1 text-sm font-bold text-black">
              Total:{" "}
              {shown
                .reduce((sum, p) => sum + (stockMap.get(p.id) ?? 0), 0)
                .toLocaleString("en-US")}
            </p>
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Product</th>
                  <th className={thCls}>Unit</th>
                  <th className={thNumCls}>Available Qty</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const qty = stockMap.get(p.id) ?? 0;
                  const low = p.low_stock_level !== null && qty <= p.low_stock_level;
                  return (
                    <tr
                      key={p.id}
                      className={`${rowCls} ${low ? "bg-red-50 hover:bg-red-50" : ""} ${!p.is_active ? "opacity-60" : ""}`}
                    >
                      <td className="py-2 pr-3 font-semibold text-black">
                        {p.name}
                        {p.code ? ` (${p.code})` : ""}
                        {low ? <span className="ml-2 text-red-700">Low stock</span> : ""}
                        {!p.is_active ? <span className="ml-2 text-gray-500">Deactivated</span> : ""}
                      </td>
                      <td className="py-2 pr-3">{p.unit}</td>
                      <td className={tdNumCls}>{qty.toLocaleString("en-US")}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold text-black">
                  <td className="py-2 pr-3">Total</td>
                  <td className="py-2 pr-3"></td>
                  <td className={tdNumCls}>
                    {shown
                      .reduce((sum, p) => sum + (stockMap.get(p.id) ?? 0), 0)
                      .toLocaleString("en-US")}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </Section>

      {msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {msg}
        </p>
      )}

      <Section title="Stock History">
        {historyRows.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No stock movements yet. Opening stock and Stock In entries will show here.
          </p>
        ) : (
          <>
          <div className={cardListCls}>
            {historyRows.map((m) => (
              <div key={m.id} className={cardCls}>
                <p className={cardTitleCls}>
                  {productName(m.product_id)}{" "}
                  <span className="text-sm font-normal text-gray-600">· {TYPE_LABELS[m.type]}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Date</span>
                  <span className={cardValueCls}>{m.date}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Qty In</span>
                  <span className={cardValueCls}>{m.qty_in || "—"}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Qty Out</span>
                  <span className={cardValueCls}>{m.qty_out || "—"}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Balance</span>
                  <span className={cardValueCls}>{m.balance.toLocaleString("en-US")}</span>
                </p>
                {m.ref_id ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Reference</span>
                    <span className="text-right font-semibold break-all text-black">{m.ref_id}</span>
                  </p>
                ) : null}
                {m.remarks ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Remarks</span>
                    <span className="text-right font-semibold break-words text-black">{m.remarks}</span>
                  </p>
                ) : null}
                {m.type !== "sale" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <EditMovementModal movement={m} productName={productName(m.product_id)} unit={productUnit(m.product_id)} />
                    <DeleteMovementButton movement={m} productName={productName(m.product_id)} />
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-gray-500">
                    Sale entry — edit or delete the bill to change it.
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Product</th>
                  <th className={thCls}>Type</th>
                  <th className={thNumCls}>Qty In</th>
                  <th className={thNumCls}>Qty Out</th>
                  <th className={thNumCls}>Balance</th>
                  <th className={thCls}>Reference</th>
                  <th className={thCls}>Remarks</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((m) => (
                  <tr key={m.id} className={rowCls}>
                    <td className="py-2 pr-3">{m.date}</td>
                    <td className="py-2 pr-3">{productName(m.product_id)}</td>
                    <td className="py-2 pr-3">{TYPE_LABELS[m.type]}</td>
                    <td className={tdNumCls}>{m.qty_in || "—"}</td>
                    <td className={tdNumCls}>{m.qty_out || "—"}</td>
                    <td className={tdNumCls}>{m.balance.toLocaleString("en-US")}</td>
                    <td className="py-2 pr-3">{m.ref_id ?? "—"}</td>
                    <td className="py-2 pr-3">{m.remarks || "—"}</td>
                    <td className="py-2 pr-3">
                      {m.type !== "sale" ? (
                        <div className="flex flex-wrap gap-2">
                          <EditMovementModal movement={m} productName={productName(m.product_id)} unit={productUnit(m.product_id)} />
                          <DeleteMovementButton movement={m} productName={productName(m.product_id)} />
                        </div>
                      ) : (
                        <span className="text-xs text-gray-500">From bill</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Section>

      <Section title="Products — Edit / Deactivate">
        {products.length === 0 ? (
          <div className="mt-3">
            <p className="text-sm text-gray-600">No products yet.</p>
            <div className="mt-3">
              <AddProductModal />
            </div>
          </div>
        ) : (
          <ul className="mt-3 flex flex-col gap-4">
            {products.map((p) => (
              <li
                key={p.id}
                className={`flex flex-wrap items-center gap-3 border-b border-gray-200 pb-4 last:border-b-0 last:pb-0 ${!p.is_active ? "opacity-60" : ""}`}
              >
                <span className="min-w-0 flex-1 text-sm font-semibold text-black">
                  {p.name}
                  {p.code ? ` (${p.code})` : ""}
                  {!p.is_active ? <span className="ml-2 font-normal text-gray-500">Deactivated</span> : ""}
                </span>
                <EditProductModal product={p} />
                <form action={p.is_active ? deactivateProductAction : reactivateProductAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton className={btnSecondarySm} pendingLabel="Working…">
                    {p.is_active ? "Deactivate" : "Reactivate"}
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
