// Parties page (Brief section 3, module 04): party list with search,
// Add Party and Receive Payment in modals, and per-party totals.
// Balances are derived live (opening + bills − payments) via lib/calc.ts.

import Link from "next/link";
import { getParties } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { partyOutstandingRows } from "@/lib/calc";
import { receivableRows } from "@/lib/list-exports";
import { deletePartyAction, reactivatePartyAction } from "@/app/actions/parties";
import { AddPartyModal, EditPartyModal } from "./forms";
import { ReceivePaymentModal } from "../payments/forms";
import { btnDangerSm, btnSecondary, btnSecondarySm } from "@/components/form-styles";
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

export default async function PartiesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; msg?: string }>;
}) {
  const { q, msg } = await searchParams;
  const query = (q ?? "").trim().toLowerCase();

  const parties = await getParties();
  const shown = parties.filter(
    (p) =>
      query === "" ||
      p.name.toLowerCase().includes(query) ||
      p.phone.toLowerCase().includes(query) ||
      p.city.toLowerCase().includes(query),
  );
  const activeParties = parties.filter((p) => p.is_active);

  // Totals per party, computed live from invoices + payments —
  // one pass for every party (partyOutstandingRows), reused for
  // both the list and the receivable section below.
  const outstanding = await partyOutstandingRows();
  const totals = new Map<string, { totalBills: number; paymentsReceived: number; balance: number }>();
  for (const r of outstanding) {
    totals.set(r.party.id, {
      totalBills: r.totalBills,
      paymentsReceived: r.paymentsReceived,
      balance: r.balance,
    });
  }

  // Payments Receivable: every client who still has to pay us,
  // largest amount first — the same list the Excel export carries.
  const receivable = receivableRows(outstanding);
  const totalReceivable = receivable.reduce((sum, r) => sum + r.balance, 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Parties (Receivable)</h1>
        <div className="flex flex-wrap gap-2">
          <AddPartyModal />
          {activeParties.length > 0 && <ReceivePaymentModal parties={activeParties} />}
        </div>
      </div>

      {msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {msg}
        </p>
      )}

      <Section title="Party List">
        <form method="get" className="mt-3 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search name, phone or city…"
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
              {parties.length === 0
                ? "No parties yet."
                : "No parties match this search."}
            </p>
            {parties.length === 0 && (
              <div className="mt-3">
                <AddPartyModal />
              </div>
            )}
          </div>
        ) : (
          <>
          {/* Phones: one card per party, every figure readable. */}
          <div className={cardListCls}>
            {shown.map((p) => {
              const t = totals.get(p.id)!;
              return (
                <div key={p.id} className={`${cardCls} ${!p.is_active ? "opacity-60" : ""}`}>
                  <p className={cardTitleCls}>
                    <Link prefetch={false} href={`/parties/${p.id}`} className="text-[#023f30] underline">
                      {p.name}
                    </Link>
                    {p.city ? ` (${p.city})` : ""}
                    {!p.is_active ? <span className="ml-2 text-sm text-gray-500">Deactivated</span> : ""}
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Phone</span>
                    <span className={cardValueCls}>{p.phone || "—"}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Total Bills</span>
                    <span className={cardValueCls}>{formatRs(t.totalBills)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Payments Received</span>
                    <span className={cardValueCls}>{formatRs(t.paymentsReceived)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Remaining Balance</span>
                    <span className={cardValueCls}>
                      {t.balance < 0 ? `Credit ${formatRs(-t.balance)}` : formatRs(t.balance)}
                    </span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link prefetch={false} href={`/parties/${p.id}`} className={btnSecondarySm}>
                      View
                    </Link>
                    <EditPartyModal party={p} />
                    {p.is_active ? (
                      <form action={deletePartyAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button
                          type="submit"
                          className={btnDangerSm}
                          title="A party with bills or payments is deactivated instead of deleted."
                        >
                          Delete
                        </button>
                      </form>
                    ) : (
                      <form action={reactivatePartyAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className={btnSecondarySm}>
                          Reactivate
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Party</th>
                  <th className={thCls}>Phone</th>
                  <th className={thNumCls}>Total Bills</th>
                  <th className={thNumCls}>Payments Received</th>
                  <th className={thNumCls}>Remaining Balance</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const t = totals.get(p.id)!;
                  return (
                    <tr key={p.id} className={`${rowCls} ${!p.is_active ? "opacity-60" : ""}`}>
                      <td className="py-2 pr-3 font-semibold text-black">
                        <Link prefetch={false} href={`/parties/${p.id}`} className="text-[#023f30] underline">
                          {p.name}
                        </Link>
                        {p.city ? ` (${p.city})` : ""}
                        {!p.is_active ? <span className="ml-2 text-gray-500">Deactivated</span> : ""}
                      </td>
                      <td className="py-2 pr-3">{p.phone || "—"}</td>
                      <td className={tdNumCls}>{formatRs(t.totalBills)}</td>
                      <td className={tdNumCls}>{formatRs(t.paymentsReceived)}</td>
                      <td className={`${tdNumCls} font-semibold text-black`}>
                        {t.balance < 0 ? `Credit ${formatRs(-t.balance)}` : formatRs(t.balance)}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex gap-2">
                          <Link prefetch={false}
                            href={`/parties/${p.id}`}
                            className={btnSecondarySm}
                          >
                            View
                          </Link>
                          <EditPartyModal party={p} />
                          {p.is_active ? (
                            <form action={deletePartyAction}>
                              <input type="hidden" name="id" value={p.id} />
                              <button
                                type="submit"
                                className={btnDangerSm}
                                title="A party with bills or payments is deactivated instead of deleted."
                              >
                                Delete
                              </button>
                            </form>
                          ) : (
                            <form action={reactivatePartyAction}>
                              <input type="hidden" name="id" value={p.id} />
                              <button type="submit" className={btnSecondarySm}>
                                Reactivate
                              </button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
        <p className="mt-3 text-xs text-gray-500">
          A party with bills or payments cannot be deleted — Delete deactivates it instead, so its
          history stays intact.
        </p>
      </Section>

      <Section
        title="Payments Receivable"
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/outstanding/export"
              className={btnSecondary}
              title="Downloads this list as an Excel sheet"
            >
              Download Excel
            </a>
            <Link prefetch={false} href="/reports/outstanding" className={btnSecondary}>
              Full report
            </Link>
          </div>
        }
      >
        <p className="mt-1 text-sm text-gray-600">
          Clients whose payments are still to be received, largest amount first.
        </p>
        {receivable.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No payments receivable — every client is fully paid.
          </p>
        ) : (
          <>
          <div className={cardListCls}>
            {receivable.map((r) => (
              <div key={r.party.id} className={cardCls}>
                <p className={cardTitleCls}>
                  <Link prefetch={false} href={`/parties/${r.party.id}`} className="text-[#023f30] underline">
                    {r.party.name}
                  </Link>
                  {r.party.city ? ` (${r.party.city})` : ""}
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Phone</span>
                  <span className={cardValueCls}>{r.party.phone || "—"}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Total Bills</span>
                  <span className={cardValueCls}>{formatRs(r.totalBills)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Payments Received</span>
                  <span className={cardValueCls}>{formatRs(r.paymentsReceived)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Amount Receivable</span>
                  <span className={cardValueCls}>{formatRs(r.balance)}</span>
                </p>
              </div>
            ))}
            <p className="px-1 text-sm font-bold text-black">
              Total ({receivable.length} client{receivable.length === 1 ? "" : "s"}):{" "}
              {formatRs(totalReceivable)}
            </p>
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Client</th>
                  <th className={thCls}>Phone</th>
                  <th className={thNumCls}>Total Bills</th>
                  <th className={thNumCls}>Payments Received</th>
                  <th className={thNumCls}>Amount Receivable</th>
                </tr>
              </thead>
              <tbody>
                {receivable.map((r) => (
                  <tr key={r.party.id} className={rowCls}>
                    <td className="py-2 pr-3 font-semibold text-black">
                      <Link prefetch={false} href={`/parties/${r.party.id}`} className="text-[#023f30] underline">
                        {r.party.name}
                      </Link>
                      {r.party.city ? ` (${r.party.city})` : ""}
                    </td>
                    <td className="py-2 pr-3">{r.party.phone || "—"}</td>
                    <td className={tdNumCls}>{formatRs(r.totalBills)}</td>
                    <td className={tdNumCls}>{formatRs(r.paymentsReceived)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>
                      {formatRs(r.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-black">
                  <td className="py-2 pr-3">
                    Total ({receivable.length} client{receivable.length === 1 ? "" : "s"})
                  </td>
                  <td className="py-2 pr-3"></td>
                  <td className={tdNumCls}>
                    {formatRs(receivable.reduce((sum, r) => sum + r.totalBills, 0))}
                  </td>
                  <td className={tdNumCls}>
                    {formatRs(receivable.reduce((sum, r) => sum + r.paymentsReceived, 0))}
                  </td>
                  <td className={tdNumCls}>{formatRs(totalReceivable)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </Section>
    </div>
  );
}
