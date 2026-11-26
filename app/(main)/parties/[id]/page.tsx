// Party detail (Brief section 3, module 04): party details, totals,
// Receive Payment, payments list and the Party Ledger. The ledger is
// DERIVED (opening + invoices + payments) — never a separate table.
// A negative remaining balance is shown as a credit (Brief section 10,
// Q7: advance payments are allowed).

import Link from "next/link";
import { notFound } from "next/navigation";
import { readTable } from "@/lib/store";
import { formatRs } from "@/lib/money";
import { partyBalance, partyLedger, partyTotals } from "@/lib/calc";
import { EditPartyForm } from "../forms";
import { DeletePaymentButton, ReceivePaymentForm } from "../../payments/forms";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded border border-gray-300 bg-white p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
      {children}
    </section>
  );
}

/** Remaining balance, shown as "Credit Rs. X" when the party has paid more than they owe. */
function BalanceText({ balance }: { balance: number }) {
  if (balance < 0) {
    return <span>Credit {formatRs(-balance)}</span>;
  }
  return <span>{formatRs(balance)}</span>;
}

export default async function PartyDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string }>;
}) {
  const { id } = await params;
  const { msg } = await searchParams;
  const parties = await readTable("parties");
  const party = parties.find((p) => p.id === id);
  if (!party) notFound();

  const [totals, balance, ledger, payments, invoices] = await Promise.all([
    partyTotals(id),
    partyBalance(id),
    partyLedger(id),
    readTable("payments"),
    readTable("invoices"),
  ]);
  const partyPayments = payments
    .filter((p) => p.party_id === id)
    .sort((a, b) =>
      a.date === b.date
        ? b.created_at.localeCompare(a.created_at)
        : b.date.localeCompare(a.date),
    );
  const invoiceNoById = new Map(invoices.map((i) => [i.id, i.invoice_no]));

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

      {msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {msg}
        </p>
      )}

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
            <p className="mt-1 text-lg font-bold text-black">
              <BalanceText balance={balance} />
            </p>
          </div>
        </div>
      </Section>

      <Section title="Receive Payment">
        {party.is_active ? (
          <ReceivePaymentForm parties={[party]} />
        ) : (
          <p className="mt-3 text-sm text-gray-600">
            This party is deactivated — reactivate it from the Parties list before receiving a
            payment.
          </p>
        )}
      </Section>

      <Section title="Payments">
        {partyPayments.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No payments received from this party yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Linked Bill</th>
                  <th className="py-2 pr-3">Remarks</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {partyPayments.map((pay) => (
                  <tr key={pay.id} className="border-b border-gray-200">
                    <td className="py-2 pr-3">{pay.date}</td>
                    <td className="py-2 pr-3 font-semibold text-black">{formatRs(pay.amount)}</td>
                    <td className="py-2 pr-3">
                      {pay.invoice_id ? (
                        <Link
                          href={`/sales/${pay.invoice_id}`}
                          className="text-[#166534] underline"
                        >
                          Bill {invoiceNoById.get(pay.invoice_id) ?? ""}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pr-3">{pay.remarks || "—"}</td>
                    <td className="py-2 pr-3">
                      {pay.invoice_id ? (
                        <span
                          className="text-xs text-gray-500"
                          title="A payment on a bill can only be removed by deleting the whole bill."
                        >
                          Delete with bill
                        </span>
                      ) : (
                        <DeletePaymentButton paymentId={pay.id} amountLabel={formatRs(pay.amount)} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">
          Payments made on a bill can only be removed by deleting the whole bill.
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
                  <td className="py-2 pr-3 font-semibold text-black">
                    {row.balance < 0 ? `Credit ${formatRs(-row.balance)}` : formatRs(row.balance)}
                  </td>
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
