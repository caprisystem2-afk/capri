// Parties page (Brief section 3, module 04): party list with search,
// Add Party form, and per-party totals. Balances are derived live
// (opening + bills − payments) via lib/calc.ts.

import Link from "next/link";
import { readTable } from "@/lib/store";
import { formatRs } from "@/lib/money";
import { partyBalance, partyTotals } from "@/lib/calc";
import { deletePartyAction, reactivatePartyAction } from "@/app/actions/parties";
import { AddPartyForm } from "./forms";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded border border-gray-300 bg-white p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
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

  const parties = await readTable("parties");
  const shown = parties.filter(
    (p) =>
      query === "" ||
      p.name.toLowerCase().includes(query) ||
      p.phone.toLowerCase().includes(query) ||
      p.city.toLowerCase().includes(query),
  );

  // Totals per party, computed live from invoices + payments.
  const totals = new Map<string, { totalBills: number; paymentsReceived: number; balance: number }>();
  for (const p of shown) {
    const [t, balance] = await Promise.all([partyTotals(p.id), partyBalance(p.id)]);
    totals.set(p.id, { ...t, balance });
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Parties</h1>
      <p className="mt-2 text-sm">
        <Link
          href="/payments/new"
          className="rounded bg-[#166534] px-3 py-2 text-sm font-semibold text-white hover:bg-[#14532d]"
        >
          Receive Payment
        </Link>
      </p>

      {msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {msg}
        </p>
      )}

      <Section title="Add Party">
        <AddPartyForm />
      </Section>

      <Section title="Party List">
        <form method="get" className="mt-3 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search name, phone or city…"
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
            {parties.length === 0
              ? "No parties yet. Add your first party above."
              : "No parties match this search."}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-2 pr-3">Party</th>
                  <th className="py-2 pr-3">Phone</th>
                  <th className="py-2 pr-3">Total Bills</th>
                  <th className="py-2 pr-3">Payments Received</th>
                  <th className="py-2 pr-3">Remaining Balance</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const t = totals.get(p.id)!;
                  return (
                    <tr key={p.id} className={`border-b border-gray-200 ${!p.is_active ? "opacity-60" : ""}`}>
                      <td className="py-2 pr-3 font-semibold text-black">
                        <Link href={`/parties/${p.id}`} className="text-[#166534] underline">
                          {p.name}
                        </Link>
                        {p.city ? ` (${p.city})` : ""}
                        {!p.is_active ? <span className="ml-2 text-gray-500">Deactivated</span> : ""}
                      </td>
                      <td className="py-2 pr-3">{p.phone || "—"}</td>
                      <td className="py-2 pr-3">{formatRs(t.totalBills)}</td>
                      <td className="py-2 pr-3">{formatRs(t.paymentsReceived)}</td>
                      <td className="py-2 pr-3 font-semibold text-black">
                        {t.balance < 0 ? `Credit ${formatRs(-t.balance)}` : formatRs(t.balance)}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex gap-2">
                          <Link
                            href={`/parties/${p.id}`}
                            className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
                          >
                            View / Edit
                          </Link>
                          {p.is_active ? (
                            <form action={deletePartyAction}>
                              <input type="hidden" name="id" value={p.id} />
                              <button
                                type="submit"
                                className="rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                                title="A party with bills or payments is deactivated instead of deleted."
                              >
                                Delete
                              </button>
                            </form>
                          ) : (
                            <form action={reactivatePartyAction}>
                              <input type="hidden" name="id" value={p.id} />
                              <button
                                type="submit"
                                className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
                              >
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
        )}
        <p className="mt-3 text-xs text-gray-500">
          A party with bills or payments cannot be deleted — Delete deactivates it instead, so its
          history stays intact.
        </p>
      </Section>
    </div>
  );
}
