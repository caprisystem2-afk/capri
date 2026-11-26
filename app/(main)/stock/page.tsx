// Stock page (Brief section 3, module 02): Add Product, Stock In,
// Stock Adjustment, Available Stock, Stock History, product edit /
// deactivate. All figures are derived live from stock_movements.

import { getProducts, getStockMovements } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { availableStockMap, stockValue } from "@/lib/calc";
import { deactivateProductAction, reactivateProductAction } from "@/app/actions/products";
import { AddProductForm, AdjustStockForm, EditProductForm, StockInForm } from "./forms";
import type { MovementType } from "@/lib/types";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<MovementType, string> = {
  opening: "Opening",
  in: "Stock In",
  sale: "Sale",
  adjustment: "Adjustment",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded border border-gray-300 bg-white p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
      {children}
    </section>
  );
}

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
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

  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Stock</h1>

      <Section title="Add Product">
        <AddProductForm />
      </Section>

      <Section title="Stock In">
        {activeProducts.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">Add a product first, then record stock coming in.</p>
        ) : (
          <StockInForm products={activeProducts} />
        )}
      </Section>

      <Section title="Stock Adjustment">
        {activeProducts.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No active products to adjust.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-gray-600">
              Use only for corrections (damage, counting difference). Every adjustment needs a reason
              and is written to Stock History.
            </p>
            <AdjustStockForm products={activeProducts} />
          </>
        )}
      </Section>

      <Section title="Available Stock">
        <form method="get" className="mt-3 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search product…"
            className="min-w-0 flex-1 rounded border border-gray-300 px-3 py-2 text-sm text-black"
          />
          <button
            type="submit"
            className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100"
          >
            Search
          </button>
        </form>
        {shown.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            {products.length === 0
              ? "No products yet. Add your first product above."
              : "No products match this search."}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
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
                {shown.map((p) => {
                  const qty = stockMap.get(p.id) ?? 0;
                  const low = p.low_stock_level !== null && qty <= p.low_stock_level;
                  return (
                    <tr
                      key={p.id}
                      className={`border-b border-gray-200 ${low ? "bg-red-50" : ""} ${!p.is_active ? "opacity-60" : ""}`}
                    >
                      <td className="py-2 pr-3 font-semibold text-black">
                        {p.name}
                        {p.code ? ` (${p.code})` : ""}
                        {low ? <span className="ml-2 text-red-700">Low stock</span> : ""}
                        {!p.is_active ? <span className="ml-2 text-gray-500">Deactivated</span> : ""}
                      </td>
                      <td className="py-2 pr-3">{p.unit}</td>
                      <td className="py-2 pr-3">{qty.toLocaleString("en-US")}</td>
                      <td className="py-2 pr-3">{formatRs(p.purchase_rate)}</td>
                      <td className="py-2 pr-3">{formatRs(p.sale_rate)}</td>
                      <td className="py-2 pr-3">{formatRs(stockValue(p, qty))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Stock History">
        {historyRows.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No stock movements yet. Opening stock and Stock In entries will show here.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Qty In</th>
                  <th className="py-2 pr-3">Qty Out</th>
                  <th className="py-2 pr-3">Balance</th>
                  <th className="py-2 pr-3">Reference</th>
                  <th className="py-2 pr-3">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((m) => (
                  <tr key={m.id} className="border-b border-gray-200">
                    <td className="py-2 pr-3">{m.date}</td>
                    <td className="py-2 pr-3">{productName(m.product_id)}</td>
                    <td className="py-2 pr-3">{TYPE_LABELS[m.type]}</td>
                    <td className="py-2 pr-3">{m.qty_in || "—"}</td>
                    <td className="py-2 pr-3">{m.qty_out || "—"}</td>
                    <td className="py-2 pr-3">{m.balance.toLocaleString("en-US")}</td>
                    <td className="py-2 pr-3">{m.ref_id ?? "—"}</td>
                    <td className="py-2 pr-3">{m.remarks || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Products — Edit / Deactivate">
        {products.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No products yet.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-4">
            {products.map((p) => (
              <li key={p.id} className="border-b border-gray-200 pb-4">
                <EditProductForm product={p} />
                <form
                  action={p.is_active ? deactivateProductAction : reactivateProductAction}
                  className="mt-2"
                >
                  <input type="hidden" name="id" value={p.id} />
                  <button
                    type="submit"
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-black hover:bg-gray-100"
                  >
                    {p.is_active ? "Deactivate" : "Reactivate"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
