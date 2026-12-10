// Party detail (Brief section 3, module 04): party details, totals,
// Receive Payment, payments list and the Party Ledger. The ledger is
// DERIVED (opening + invoices + payments) — never a separate table.
// A negative remaining balance is shown as a credit (Brief section 10,
// Q7: advance payments are allowed).

import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoices, getParties, getPayments } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { partyBalance, partyLedger, partyTotals } from "@/lib/calc";
import { EditPartyModal } from "../forms";
import { DeletePaymentButton, EditPaymentModal, ReceivePaymentModal } from "../../payments/forms";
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
  const parties = await getParties();
  const party = parties.find((p) => p.id === id);
  if (!party) notFound();

  const [totals, balance, ledger, payments, invoices] = await Promise.all([
    partyTotals(id),
    partyBalance(id),
    partyLedger(id),
    getPayments(),
    getInvoices(),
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
        <Link prefetch={false} href="/parties" className="text-[#023f30] underline">
          ← Back to Parties
        </Link>
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">
          {party.name}
          {!party.is_active ? <span className="ml-2 text-base font-normal text-gray-500">(Deactivated)</span> : ""}
        </h1>
        <EditPartyModal party={party} />
      </div>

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
          <div className="rounded border border-[#cfe3d8] p-3">
            <p className="font-semibold text-black">Previous (Opening) Balance</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(party.opening_balance)}</p>
          </div>
          <div className="rounded border border-[#cfe3d8] p-3">
            <p className="font-semibold text-black">Total Bills</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(totals.totalBills)}</p>
          </div>
          <div className="rounded border border-[#cfe3d8] p-3">
            <p className="font-semibold text-black">Payments Received</p>
            <p className="mt-1 text-lg font-bold text-black">{formatRs(totals.paymentsReceived)}</p>
          </div>
          <div className="rounded border border-[#cfe3d8] p-3">
            <p className="font-semibold text-black">Remaining Balance</p>
            <p className="mt-1 text-lg font-bold text-black">
              <BalanceText balance={balance} />
            </p>
          </div>
        </div>
      </Section>

      <Section
        title="Payments"
        actions={
          party.is_active ? (
            <ReceivePaymentModal parties={[party]} />
          ) : (
            <span className="text-sm text-gray-600">
              This party is deactivated — reactivate it from the Parties list before receiving a
              payment.
            </span>
          )
        }
      >
        {partyPayments.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No payments received from this party yet.</p>
        ) : (
          <>
          <div className={cardListCls}>
            {partyPayments.map((pay) => (
              <div key={pay.id} className={cardCls}>
                <p className={cardTitleCls}>{formatRs(pay.amount)}</p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Date</span>
                  <span className={cardValueCls}>{pay.date}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Linked Bill</span>
                  <span className={cardValueCls}>
                    {pay.invoice_id ? (
                      <Link prefetch={false} href={`/sales/${pay.invoice_id}`} className="text-[#023f30] underline">
                        Bill {invoiceNoById.get(pay.invoice_id) ?? ""}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </span>
                </p>
                {pay.remarks ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Remarks</span>
                    <span className="text-right font-semibold break-words text-black">{pay.remarks}</span>
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {pay.invoice_id ? (
                    <span
                      className="text-xs text-gray-500"
                      title="A payment on a bill is edited or removed through the bill itself (Edit Bill / Delete Bill)."
                    >
                      Edit/Delete with bill
                    </span>
                  ) : (
                    <>
                      <EditPaymentModal payment={pay} />
                      <DeletePaymentButton paymentId={pay.id} amountLabel={formatRs(pay.amount)} />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thNumCls}>Amount</th>
                  <th className={thCls}>Linked Bill</th>
                  <th className={thCls}>Remarks</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {partyPayments.map((pay) => (
                  <tr key={pay.id} className={rowCls}>
                    <td className="py-2 pr-3">{pay.date}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(pay.amount)}</td>
                    <td className="py-2 pr-3">
                      {pay.invoice_id ? (
                        <Link prefetch={false}
                          href={`/sales/${pay.invoice_id}`}
                          className="text-[#023f30] underline"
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
                          title="A payment on a bill is edited or removed through the bill itself (Edit Bill / Delete Bill)."
                        >
                          Edit/Delete with bill
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <EditPaymentModal payment={pay} />
                          <DeletePaymentButton paymentId={pay.id} amountLabel={formatRs(pay.amount)} />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        <p className="mt-3 text-xs text-gray-500">
          Payments made on a bill are edited or removed through the bill itself (Edit Bill / Delete Bill).
        </p>
      </Section>

      <Section title="Party Ledger">
        {ledger.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No ledger entries yet.</p>
        ) : (
          <>
          <div className={cardListCls}>
            {ledger.map((row, i) => (
              <div key={i} className={cardCls}>
                <p className={cardTitleCls}>{row.description}</p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Date</span>
                  <span className={cardValueCls}>{row.date}</span>
                </p>
                {row.debit > 0 ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Debit (Bill)</span>
                    <span className={cardValueCls}>{formatRs(row.debit)}</span>
                  </p>
                ) : null}
                {row.credit > 0 ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Credit (Payment)</span>
                    <span className={cardValueCls}>{formatRs(row.credit)}</span>
                  </p>
                ) : null}
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Running Balance</span>
                  <span className={cardValueCls}>
                    {row.balance < 0 ? `Credit ${formatRs(-row.balance)}` : formatRs(row.balance)}
                  </span>
                </p>
              </div>
            ))}
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Description</th>
                  <th className={thNumCls}>Debit (Bill)</th>
                  <th className={thNumCls}>Credit (Payment)</th>
                  <th className={thNumCls}>Running Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((row, i) => (
                  <tr key={i} className={rowCls}>
                    <td className="py-2 pr-3">{row.date}</td>
                    <td className="py-2 pr-3">{row.description}</td>
                    <td className={tdNumCls}>{row.debit > 0 ? formatRs(row.debit) : "—"}</td>
                    <td className={tdNumCls}>{row.credit > 0 ? formatRs(row.credit) : "—"}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>
                      {row.balance < 0 ? `Credit ${formatRs(-row.balance)}` : formatRs(row.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Section>
    </div>
  );
}
