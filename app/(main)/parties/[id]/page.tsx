// Party detail (Brief section 3, module 04): party details, totals and
// the Party Ledger. The ledger is DERIVED (opening + invoices +
// payments) — never a separate table. Receive Payment is Phase 3; the
// note below says so instead of building it here.

import Link from "next/link";
import { notFound } from "next/navigation";
import { readTable } from "@/lib/store";
import { formatRs } from "@/lib/money";
import { partyBalance, partyLedger, partyTotals } from "@/lib/calc";
import { EditPartyForm } from "../forms";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded border border-gray-300 bg-white p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
      {children}
    </section>
  );
}

export default async function PartyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const parties = await readTable("parties");
  const party = parties.find((p) => p.id === id);
  if (!party) notFound();

  const [totals, balance, ledger] = await Promise.all([
    partyTotals(id),
    partyBalance(id),
    partyLedger(id),
  ]);

  return (
    <div>
      <p className="text-sm">
        <Link href="/parties" className="text-[#166534] underline">
          ← Back to Parties
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-black">
        {party.name}
        {!party.is_active ? <span className="ml-2 text-base font-normal text-gray-500">(Deactivated)</span> : ""}
      </h1>

      <Section title="Party Details">
        <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-black">Phone</dt>
            <dd>{party.phone || "—"}</dd>
          </div>
          <div>
            <dt className="font-semibold text-black">City</dt>
            <dd>{party.city || "—"}</dd>
          </div>
          <div>
            <dt className="font-semibold text-black">Address</dt>
            <dd>{party.address || "—"}</dd>
          </div>
          <div>
            <dt className="font-semibold text-black">Notes</dt>
            <dd>{party.notes || "—"}</dd>
          </div>
        </dl>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          <div className="rounded border border-gray-200 p-3">
            <p className="font-semibold text-black">Previous (Opening) Balance</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(party.opening_balance)}</p>
          </div>
          <div className="rounded border border-gray-200 p-3">
            <p className="font-semibold text-black">Total Bills</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(totals.totalBills)}</p>
          </div>
          <div className="rounded border border-gray-200 p-3">
            <p className="font-semibold text-black">Payments Received</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(totals.paymentsReceived)}</p>
          </div>
          <div className="rounded border border-gray-200 p-3">
            <p className="font-semibold text-black">Remaining Balance</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(balance)}</p>
          </div>
        </div>
        <p className="mt-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
          Receive Payment (payments outside a bill) comes in Phase 3 — it is not part of this
          screen yet.
        </p>
      </Section>

      <Section title="Party Ledger">
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-300 text-left">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Description</th>
                <th className="py-2 pr-3">Debit (Bill)</th>
                <th className="py-2 pr-3">Credit (Payment)</th>
                <th className="py-2 pr-3">Running Balance</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((row, i) => (
                <tr key={i} className="border-b border-gray-200">
                  <td className="py-2 pr-3">{row.date}</td>
                  <td className="py-2 pr-3">{row.description}</td>
                  <td className="py-2 pr-3">{row.debit > 0 ? formatRs(row.debit) : "—"}</td>
                  <td className="py-2 pr-3">{row.credit > 0 ? formatRs(row.credit) : "—"}</td>
                  <td className="py-2 pr-3 font-semibold text-black">{formatRs(row.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Edit Party">
        <EditPartyForm party={party} />
      </Section>
    </div>
  );
}
