// Receive Payment — quick entry for any party (Brief section 3,
// module 04). Linked from the Parties list and from each party's page.
// A payment here is standalone (not tied to a bill): it reduces the
// party's remaining balance and appears in the Party Ledger.

import Link from "next/link";
import { readTable } from "@/lib/store";
import { ReceivePaymentForm } from "../forms";

export const dynamic = "force-dynamic";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ party?: string }>;
}) {
  const { party: partyId } = await searchParams;
  const parties = (await readTable("parties")).filter((p) => p.is_active);

  return (
    <div>
      <p className="text-sm">
        <Link href="/parties" className="text-[#166534] underline">
          ← Back to Parties
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-black">Receive Payment</h1>

      {parties.length === 0 ? (
        <p className="mt-4 rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
          No active parties yet. Add a party first, then receive a payment from them.
        </p>
      ) : (
        <section className="mt-6 rounded border border-gray-300 bg-white p-5">
          <h2 className="text-lg font-bold text-black">Payment Details</h2>
          <ReceivePaymentForm parties={parties} defaultPartyId={partyId} />
        </section>
      )}
    </div>
  );
}
