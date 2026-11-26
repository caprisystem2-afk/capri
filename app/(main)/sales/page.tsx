// Sales & Billing list (Brief section 3, module 03): every bill with
// its amounts. Click a bill to view and print it.

import Link from "next/link";
import { readTable } from "@/lib/store";
import { formatRs } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; msg?: string }>;
}) {
  const { saved, msg } = await searchParams;
  const [invoices, parties] = await Promise.all([readTable("invoices"), readTable("parties")]);
  const partyName = (id: string) => parties.find((p) => p.id === id)?.name ?? "Unknown party";

  const savedInvoice = saved ? invoices.find((i) => i.id === saved) : undefined;
  const savedMsg = savedInvoice
    ? `Bill ${savedInvoice.invoice_no} saved. Total ${formatRs(savedInvoice.bill_total)}, Remaining ${formatRs(savedInvoice.remaining_balance)}${savedInvoice.remaining_balance < 0 ? ` (Credit ${formatRs(-savedInvoice.remaining_balance)})` : ""}.`
    : null;

  const sorted = [...invoices].sort((a, b) =>
    a.date === b.date ? b.created_at.localeCompare(a.created_at) : b.date.localeCompare(a.date),
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Sales &amp; Billing</h1>
        <Link
          href="/sales/new"
          className="rounded bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532d]"
        >
          + New Bill
        </Link>
      </div>

      {savedMsg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {savedMsg}
        </p>
      )}
      {msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {msg}
        </p>
      )}

      {sorted.length === 0 ? (
        <p className="mt-4 rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
          No bills yet. Create your first bill with the New Bill button.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-gray-300 bg-white p-5">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-300 text-left">
                <th className="py-2 pr-3">Invoice No.</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Party</th>
                <th className="py-2 pr-3">Bill Amount</th>
                <th className="py-2 pr-3">Paid</th>
                <th className="py-2 pr-3">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((inv) => (
                <tr key={inv.id} className="border-b border-gray-200">
                  <td className="py-2 pr-3 font-semibold">
                    <Link href={`/sales/${inv.id}`} className="text-[#166534] underline">
                      {inv.invoice_no}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{inv.date}</td>
                  <td className="py-2 pr-3">{partyName(inv.party_id)}</td>
                  <td className="py-2 pr-3">{formatRs(inv.bill_total)}</td>
                  <td className="py-2 pr-3">{formatRs(inv.paid_amount)}</td>
                  <td className="py-2 pr-3 font-semibold text-black">{formatRs(inv.remaining_balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
