// Daily Stock — temporary fixed register (client order
// 2026-12-14). One simple page while the client learns the
// system: har item ki ek row — Opening Balance, Stock In,
// Stock Out, Remaining Balance — aur side par "Aaj Factory Mein
// Kya Aaya" detail likhne ki jagah, jahan se wo utha kar khate
// mein likh sake. Register stock_movements se banta hai (koi
// naya SQL nahi); sirf detail lines ko capri-daily-stock.sql
// chahiye, tab tak wo hissa saaf message dikhata hai.

import Link from "next/link";
import { getDailyStockDetails, getProducts, getStockMovements } from "@/lib/db";
import { todayISO } from "@/lib/money";
import { buildRegister, dailyStockEntries, formatQty, shiftDateISO } from "@/lib/daily-stock-math";
import {
  AddDetailModal,
  AddItemModal,
  DeleteDetailButton,
  DeleteStockEntryButton,
  EditDetailModal,
  EditStockEntryModal,
  PrintRegisterButton,
  StockEntryModal,
  type DailyStockFormData,
} from "./forms";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

const navBtnCls =
  "rounded border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]";
const filterInputCls =
  "rounded border border-gray-300 px-3 py-2 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]";

export default async function DailyStockPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; msg?: string }>;
}) {
  const params = await searchParams;
  const date =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayISO();
  const prevDate = shiftDateISO(date, -1);
  const nextDate = shiftDateISO(date, 1);

  const [products, movements, details] = await Promise.all([
    getProducts(),
    getStockMovements(),
    getDailyStockDetails(),
  ]);

  const register = buildRegister(products, movements, date);
  const entries = dailyStockEntries(movements, date);
  const productName = new Map(products.map((p) => [p.id, p]));
  const dayDetails = (details ?? []).filter((d) => d.date === date);
  const formData: DailyStockFormData = { products, date };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-black">Daily Stock — Roz ka Stock Register</h1>
          <p className="mt-1 text-sm text-gray-600">
            Har item ka hisab ek hi page par: kal ka baqi (Opening), aaj aaya (Stock In), aaj gaya
            (Stock Out), ab baqi (Remaining). Kal ka Remaining khud aaj ka Opening ban jata hai.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StockEntryModal data={formData} direction="in" />
          <StockEntryModal data={formData} direction="out" />
          <AddItemModal data={formData} />
          <PrintRegisterButton />
        </div>
      </div>

      {params.msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900 print:hidden">
          {params.msg}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-2 print:hidden">
        <Link prefetch={false} href={`/daily-stock?date=${prevDate}`} className={navBtnCls}>
          ← Pichla Din
        </Link>
        <form method="get" className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            Din (Date)
            <input type="date" name="date" defaultValue={date} className={filterInputCls} />
          </label>
          <button type="submit" className={navBtnCls}>
            Din Dikhao
          </button>
        </form>
        <Link prefetch={false} href={`/daily-stock?date=${nextDate}`} className={navBtnCls}>
          Agla Din →
        </Link>
        <Link prefetch={false} href="/daily-stock" className={navBtnCls}>
          Aaj
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5 lg:col-span-2 print:border-0 print:p-0">
          <h2 className="text-lg font-bold text-black">Stock Register — {date}</h2>
          {register.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">
              Abhi koi item nahi hai. Upar <strong>+ Naya Item</strong> dabao, item ka naam aur aaj
              kitna stock hai wo likho — phir roz Stock In / Stock Out likhte jao, Remaining khud
              banta rahega.
            </p>
          ) : (
            <>
              {/* Phone: one card per item, no sideways scroll. */}
              <div className="mt-3 space-y-3 sm:hidden print:hidden">
                {register.map((r) => (
                  <div key={r.product.id} className="rounded border border-[#cfe3d8] bg-white p-3">
                    <p className="font-semibold text-black">
                      {r.product.name}{" "}
                      <span className="text-sm font-normal text-gray-500">({r.product.unit})</span>
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-sm tabular-nums">
                      <p className="flex justify-between gap-2">
                        <span className="text-gray-600">Opening</span>
                        <span className="font-semibold text-black">{formatQty(r.opening)}</span>
                      </p>
                      <p className="flex justify-between gap-2">
                        <span className="text-gray-600">Stock In</span>
                        <span className="font-semibold text-green-800">{formatQty(r.stockIn)}</span>
                      </p>
                      <p className="flex justify-between gap-2">
                        <span className="text-gray-600">Stock Out</span>
                        <span className="font-semibold text-red-800">{formatQty(r.stockOut)}</span>
                      </p>
                      <p className="flex justify-between gap-2">
                        <span className="text-gray-600">Remaining</span>
                        <span className="font-bold text-black">{formatQty(r.remaining)}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 hidden overflow-x-auto sm:block print:block">
                <table className={tableCls}>
                  <thead>
                    <tr className={headRowCls}>
                      <th className={thCls}>Item</th>
                      <th className={thNumCls}>Opening Balance</th>
                      <th className={thNumCls}>Stock In (Aaya)</th>
                      <th className={thNumCls}>Stock Out (Gaya)</th>
                      <th className={thNumCls}>Remaining Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {register.map((r) => (
                      <tr key={r.product.id} className={rowCls}>
                        <td className="py-2 pr-3 font-semibold text-black">
                          {r.product.name}{" "}
                          <span className="text-xs font-normal text-gray-500">({r.product.unit})</span>
                        </td>
                        <td className={tdNumCls}>{formatQty(r.opening)}</td>
                        <td className={`${tdNumCls} font-semibold text-green-800`}>
                          {r.stockIn > 0 ? formatQty(r.stockIn) : "—"}
                        </td>
                        <td className={`${tdNumCls} font-semibold text-red-800`}>
                          {r.stockOut > 0 ? formatQty(r.stockOut) : "—"}
                        </td>
                        <td className={`${tdNumCls} font-bold text-black`}>{formatQty(r.remaining)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="mt-5 print:hidden">
            <h3 className="text-base font-bold text-black">Aaj ki Stock Entries — {date}</h3>
            {entries.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">
                Is din is page se koi Stock In / Out nahi likha gaya. Upar walay button se likho.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-100">
                {entries.map((e) => {
                  const p = productName.get(e.product_id);
                  const isOut = e.qty_out > 0;
                  const qty = isOut ? e.qty_out : e.qty_in;
                  const label = `${isOut ? "Stock Out" : "Stock In"} ${formatQty(qty)} ${p?.unit ?? ""} ${p?.name ?? ""}`;
                  return (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <p className="min-w-0 text-sm text-black">
                        <span className={`font-semibold ${isOut ? "text-red-800" : "text-green-800"}`}>
                          {isOut ? "− Stock Out" : "+ Stock In"}
                        </span>{" "}
                        {formatQty(qty)} {p?.unit} — {p?.name}
                        {e.remarks && <span className="block text-xs text-gray-500">{e.remarks}</span>}
                      </p>
                      <div className="flex gap-2">
                        <EditStockEntryModal data={formData} entry={e} />
                        <DeleteStockEntryButton entryId={e.id} date={date} label={label} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-xs text-gray-500">
              Bill/sale se gaya stock bhi register ke Stock Out mein khud shamil ho jata hai.
            </p>
          </div>
        </section>

        <section className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-black">Aaj Factory Mein Kya Aaya</h2>
            {details !== null && <AddDetailModal date={date} />}
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Jo cheez factory mein aayi — wrapper, dabba, carton, cheeni — yahan detail likh do,
            kidhar gayi ye bhi. Phir yahan se utha kar khate mein likh lena.
          </p>
          {details === null ? (
            <p className="mt-3 rounded border border-yellow-400 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
              Ye detail wala hissa chalane ke liye ek dafa database update chalana hai: Supabase
              mein <strong>capri-daily-stock.sql</strong> run karo. Tab tak register (left side)
              poori tarah chalta rahega — kuch rukega nahi.
            </p>
          ) : dayDetails.length === 0 ? (
            <p className="mt-3 text-sm text-gray-600">
              Is din koi detail nahi likhi. <strong>+ Detail Likho</strong> dabao aur pehli cheez
              likho.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-gray-100">
              {dayDetails.map((d) => (
                <li key={d.id} className="py-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 text-sm text-black">
                      <span className="font-semibold">{d.item_name}</span>
                      {d.qty_text && <span> — {d.qty_text}</span>}
                      {d.note && <span className="block text-xs text-gray-500">{d.note}</span>}
                    </p>
                    <div className="flex gap-2">
                      <EditDetailModal date={date} detail={d} />
                      <DeleteDetailButton detailId={d.id} date={date} label={d.item_name} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
