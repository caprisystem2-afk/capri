// Daily (roz ka hisab): one page for the whole day's cash book,
// built for a first-time user. Bank balance at the top, one
// "Entry Add Karo" button, and every entry posts to the right
// ledger automatically — expenses to the P&L, vendor payments
// to the vendor payable, party payments to the party balance.
// Cash movements made on other pages (bill payments, expenses,
// vendor payments) appear here too, read-only, so the bank
// balance always matches the ledgers. Until
// capri-daily-page.sql is run, the page shows a clear
// run-the-SQL message and stays read-only.

import {
  getAllVendors,
  getDailyBank,
  getDailyEntries,
  getExpenseCategories,
  getExpenses,
  getInvoices,
  getParties,
  getPayments,
  getVendorPayments,
} from "@/lib/db";
import { formatRs, todayISO } from "@/lib/money";
import {
  allCashMovements,
  bankOpeningForDay,
  buildDailyRows,
  dayTotals,
  employeeAdvanceSummary,
  knownEmployeeNames,
} from "@/lib/daily-math";
import {
  AddEntryModal,
  DeleteEntryButton,
  EditEntryModal,
  SetBankBalanceModal,
  SetupStrip,
  type DailyFormData,
} from "./forms";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

export const dynamic = "force-dynamic";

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

function BalanceCard({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="min-w-0 rounded border border-[#cfe3d8] bg-[#e9f4ec] px-4 py-3">
      <p className="text-xs font-semibold tracking-wide text-gray-600 uppercase">{label}</p>
      <p
        className={`whitespace-nowrap tabular-nums ${strong ? "text-lg font-bold sm:text-xl" : "text-base font-semibold sm:text-lg"} text-black`}
      >
        {formatRs(value)}
      </p>
    </div>
  );
}

const filterInputCls =
  "rounded border border-gray-300 px-3 py-2 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]";
const filterBtnCls =
  "rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]";

export default async function DailyPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; msg?: string }>;
}) {
  const params = await searchParams;
  const date =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayISO();

  const [dailyEntries, dailyBank, payments, expenses, vendorPayments, parties, vendors, categories, invoices] =
    await Promise.all([
      getDailyEntries(),
      getDailyBank(),
      getPayments(),
      getExpenses(),
      getVendorPayments(),
      getParties(),
      getAllVendors(),
      getExpenseCategories(),
      getInvoices(),
    ]);

  const sqlReady = dailyEntries !== null && dailyBank !== null;
  const entries = dailyEntries ?? [];
  const bankRows = dailyBank ?? [];

  const movements = allCashMovements(entries, payments, expenses, vendorPayments);
  const opening = bankOpeningForDay(bankRows, movements, date);
  const totals = dayTotals(movements, date);
  const closing = opening + totals.net;

  const rows = buildDailyRows(date, opening, entries, payments, expenses, vendorPayments, {
    partyName: new Map(parties.map((p) => [p.id, p.name])),
    vendorName: new Map(vendors.map((v) => [v.id, v.name])),
    categoryName: new Map(categories.map((c) => [c.id, c.name])),
    invoiceNo: new Map(invoices.map((i) => [i.id, i.invoice_no])),
  });

  const advances = employeeAdvanceSummary(entries);
  const formData: DailyFormData = {
    parties,
    vendors,
    categories,
    employeeNames: knownEmployeeNames(entries),
    date,
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-black">Daily — Roz ka Hisab</h1>
          <p className="mt-1 text-sm text-gray-600">
            Ek hi page par saara din ka hisab: paisa aaya, paisa gaya, bank balance khud update.
          </p>
        </div>
        {sqlReady && <AddEntryModal data={formData} />}
      </div>

      {params.msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {params.msg}
        </p>
      )}

      {!sqlReady && (
        <p className="mt-4 rounded border border-yellow-400 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
          Daily page ke liye ek dafa database update chalana hai: Supabase mein{" "}
          <strong>capri-daily-page.sql</strong> run karo, phir ye page poori tarah kaam karega.
          Tab tak neeche aaj ki entries sirf dekh sakte ho — kuch save nahi hoga, aur baqi app
          bilkul theek chalti rahegi.
        </p>
      )}

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold text-black">
          Din (Date)
          <input type="date" name="date" defaultValue={date} className={filterInputCls} />
        </label>
        <button type="submit" className={filterBtnCls}>
          Din Dikhao
        </button>
      </form>

      <Section
        title={`Bank / Cash — ${date}`}
        actions={sqlReady ? <SetBankBalanceModal date={date} opening={opening} /> : undefined}
      >
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <BalanceCard label="Din ki Shuruaat (Opening)" value={opening} />
          <BalanceCard label="Aaj Aaya (Received)" value={totals.totalIn} />
          <BalanceCard label="Aaj Gaya (Paid)" value={totals.totalOut} />
          <BalanceCard label="Ab Bank Mein (Closing)" value={closing} strong />
        </div>
        <p className="mt-3 text-sm text-gray-600">
          Net aaj:{" "}
          <span className="font-semibold text-black">
            {totals.net >= 0 ? "+" : "−"}
            {formatRs(Math.abs(totals.net))}
          </span>{" "}
          — har entry ke saath ye balance khud badalta rahega.
        </p>
      </Section>

      <SetupStrip />

      <Section title={`Aaj ki Entries — ${date}`}>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            Is din koi entry nahi hai. Upar wala <strong>+ Entry Add Karo</strong> button dabao aur
            pehli entry likho — ghar kharcha, vendor payment, party se payment, jo bhi ho.
          </p>
        ) : (
          <>
          {/* Phone: one card per entry, so paisa aaya/gaya and the
              bank balance are never hidden behind a sideways scroll. */}
          <div className="mt-3 space-y-3 sm:hidden">
            {rows.map((r) => (
              <div key={r.key} className="rounded border border-[#cfe3d8] bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-semibold text-black">
                    {r.typeLabel}
                    {r.name && <span className="block text-sm font-normal text-gray-600">{r.name}</span>}
                  </p>
                  {r.amountIn > 0 ? (
                    <p className="shrink-0 font-semibold whitespace-nowrap text-green-800 tabular-nums">
                      +{formatRs(r.amountIn)}
                    </p>
                  ) : (
                    <p className="shrink-0 font-semibold whitespace-nowrap text-red-800 tabular-nums">
                      −{formatRs(r.amountOut)}
                    </p>
                  )}
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {r.time}
                  {r.note && <> · {r.note}</>}
                  {r.source && <> · {r.source} se</>}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2">
                  <p className="text-sm text-gray-600">
                    Bank Balance:{" "}
                    <span className="font-semibold whitespace-nowrap text-black tabular-nums">
                      {formatRs(r.balance)}
                    </span>
                  </p>
                  {r.entry && sqlReady && (
                    <div className="flex gap-2">
                      <EditEntryModal data={formData} entry={r.entry} />
                      <DeleteEntryButton
                        entryId={r.entry.id}
                        date={date}
                        amountLabel={formatRs(r.entry.amount)}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div className="rounded border border-[#cfe3d8] bg-[#e9f4ec] p-3 text-sm text-black">
              <p className="font-bold">Din ka Total</p>
              <div className="mt-1 space-y-1 tabular-nums">
                <p className="flex justify-between">
                  <span>Aaya (In)</span>
                  <span className="font-semibold text-green-800">{formatRs(totals.totalIn)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Gaya (Out)</span>
                  <span className="font-semibold text-red-800">{formatRs(totals.totalOut)}</span>
                </p>
                <p className="flex justify-between border-t border-[#cfe3d8] pt-1">
                  <span>Ab Bank Mein</span>
                  <span className="font-bold">{formatRs(closing)}</span>
                </p>
              </div>
            </div>
          </div>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Time</th>
                  <th className={thCls}>Type</th>
                  <th className={thCls}>Naam</th>
                  <th className={thCls}>Note</th>
                  <th className={thNumCls}>Aaya (In)</th>
                  <th className={thNumCls}>Gaya (Out)</th>
                  <th className={thNumCls}>Bank Balance</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={rowCls}>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.time}</td>
                    <td className="py-2 pr-3">
                      {r.typeLabel}
                      {r.source && (
                        <span className="block text-xs text-gray-500">{r.source} se</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{r.name || "—"}</td>
                    <td className="py-2 pr-3">{r.note || "—"}</td>
                    <td className={`${tdNumCls} font-semibold text-green-800`}>
                      {r.amountIn > 0 ? formatRs(r.amountIn) : "—"}
                    </td>
                    <td className={`${tdNumCls} font-semibold text-red-800`}>
                      {r.amountOut > 0 ? formatRs(r.amountOut) : "—"}
                    </td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(r.balance)}</td>
                    <td className="py-2 pr-3">
                      {r.entry && sqlReady ? (
                        <div className="flex gap-2">
                          <EditEntryModal data={formData} entry={r.entry} />
                          <DeleteEntryButton
                            entryId={r.entry.id}
                            date={date}
                            amountLabel={formatRs(r.entry.amount)}
                          />
                        </div>
                      ) : (
                        <span className="text-xs text-gray-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-black">
                  <td colSpan={4} className="py-2 pr-3">
                    Din ka Total
                  </td>
                  <td className={tdNumCls}>{formatRs(totals.totalIn)}</td>
                  <td className={tdNumCls}>{formatRs(totals.totalOut)}</td>
                  <td className={tdNumCls}>{formatRs(closing)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </Section>

      {advances.length > 0 && (
        <Section title="Employee Advance — Kis ko Kitna Diya">
          <div className="mt-3 space-y-3 sm:hidden">
            {advances.map((a) => (
              <div key={a.name} className="rounded border border-[#cfe3d8] bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-semibold text-black">{a.name}</p>
                  <p className="shrink-0 text-right">
                    <span className="block text-xs text-gray-500">Advance Baqi</span>
                    <span className="font-bold whitespace-nowrap text-black tabular-nums">
                      {formatRs(a.balance)}
                    </span>
                  </p>
                </div>
                <p className="mt-1 text-sm text-gray-600 tabular-nums">
                  Advance Diya: {formatRs(a.advance)} · Salary / Payment Diya: {formatRs(a.payment)}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Employee</th>
                  <th className={thNumCls}>Advance Diya</th>
                  <th className={thNumCls}>Salary / Payment Diya</th>
                  <th className={thNumCls}>Advance Baqi</th>
                </tr>
              </thead>
              <tbody>
                {advances.map((a) => (
                  <tr key={a.name} className={rowCls}>
                    <td className="py-2 pr-3 font-semibold text-black">{a.name}</td>
                    <td className={tdNumCls}>{formatRs(a.advance)}</td>
                    <td className={tdNumCls}>{formatRs(a.payment)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(a.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Salary/payment pehle advance se kat-ti hai — jo advance baqi hai, wo yahan dikhta hai.
          </p>
        </Section>
      )}
    </div>
  );
}
