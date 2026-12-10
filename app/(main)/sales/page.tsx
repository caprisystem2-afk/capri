// Sales & Billing list (Brief section 3, module 03): every bill with
// its amounts. Click a bill to view and print it. New Bill opens as a
// large modal on this page — the bill-form data (parties, products,
// stock, balances, next invoice number) is loaded here, where the
// modal lives.

import Link from "next/link";
import { getAllVendors, getInvoiceItems, getInvoices, getParties, getProducts, getSettings, getVendors } from "@/lib/db";
import { availableStockMap, nextInvoiceNo, partyOutstandingRows } from "@/lib/calc";
import { formatRs } from "@/lib/money";
import { EditBillModal, NewBillModal, type BillFormData } from "./form";
import { buildEditBillData } from "./edit-bill-data";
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

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; msg?: string }>;
}) {
  const { saved, msg } = await searchParams;
  const [invoices, parties, products, settings, stockMap, vendors, allVendors, items] =
    await Promise.all([
      getInvoices(),
      getParties(),
      getProducts(),
      getSettings(),
      availableStockMap(),
      getVendors(),
      getAllVendors(),
      getInvoiceItems(),
    ]);
  const partyName = (id: string) => parties.find((p) => p.id === id)?.name ?? "Unknown party";

  const savedInvoice = saved ? invoices.find((i) => i.id === saved) : undefined;
  const savedMsg = savedInvoice
    ? `Bill ${savedInvoice.invoice_no} saved. Total ${formatRs(savedInvoice.bill_total)}, Remaining ${formatRs(savedInvoice.remaining_balance)}${savedInvoice.remaining_balance < 0 ? ` (Credit ${formatRs(-savedInvoice.remaining_balance)})` : ""}.`
    : null;

  const sorted = [...invoices].sort((a, b) =>
    a.date === b.date ? b.created_at.localeCompare(a.created_at) : b.date.localeCompare(a.date),
  );

  // Bill-form data for the New Bill modal.
  const activeParties = parties.filter((p) => p.is_active);
  const activeProducts = products.filter((p) => p.is_active);
  const balances: Record<string, number> = {};
  for (const r of await partyOutstandingRows()) {
    balances[r.party.id] = r.balance;
  }
  const stock: Record<string, number> = {};
  for (const p of activeProducts) {
    stock[p.id] = stockMap.get(p.id) ?? 0;
  }
  const billData: BillFormData = {
    parties: activeParties,
    products: activeProducts,
    stock,
    balances,
    nextInvoiceNo: nextInvoiceNo(settings.invoice_prefix, invoices, settings.last_invoice_no ?? 0),
    vendors: vendors.map((v) => ({
      id: v.id,
      name: v.name,
      company: v.company_name ?? null,
      phone: v.phone ?? null,
    })),
  };

  const editFor = (inv: (typeof sorted)[number]) =>
    buildEditBillData({
      invoice: inv,
      items,
      parties,
      products,
      vendors: allVendors,
      stockMap,
      balances,
      nextInvoiceNo: billData.nextInvoiceNo,
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Sales &amp; Billing</h1>
        <NewBillModal data={billData} />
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
        <div className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <p className="text-sm text-gray-700">No bills yet.</p>
          <div className="mt-3">
            <NewBillModal data={billData} />
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          {/* Phones: one card per bill. */}
          <div className={`${cardListCls} mt-0`}>
            {sorted.map((inv) => (
              <div key={inv.id} className={cardCls}>
                <p className={cardTitleCls}>
                  <Link prefetch={false} href={`/sales/${inv.id}`} className="text-[#023f30] underline">
                    {inv.invoice_no}
                  </Link>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Date</span>
                  <span className={cardValueCls}>{inv.date}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Party</span>
                  <span className="text-right font-semibold break-words text-black">
                    {partyName(inv.party_id)}
                  </span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Bill Amount</span>
                  <span className={cardValueCls}>{formatRs(inv.bill_total)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Paid</span>
                  <span className={cardValueCls}>{formatRs(inv.paid_amount)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Remaining</span>
                  <span className={cardValueCls}>{formatRs(inv.remaining_balance)}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <EditBillModal
                    data={editFor(inv).data}
                    edit={editFor(inv).edit}
                    buttonClassName="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-gray-100"
                  />
                </div>
              </div>
            ))}
          </div>
          <div className={`${tableWrapCls} mt-0`}>
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Invoice No.</th>
                <th className={thCls}>Date</th>
                <th className={thCls}>Party</th>
                <th className={thNumCls}>Bill Amount</th>
                <th className={thNumCls}>Paid</th>
                <th className={thNumCls}>Remaining</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((inv) => (
                <tr key={inv.id} className={rowCls}>
                  <td className="py-2 pr-3 font-semibold">
                    <Link prefetch={false} href={`/sales/${inv.id}`} className="text-[#023f30] underline">
                      {inv.invoice_no}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{inv.date}</td>
                  <td className="py-2 pr-3">{partyName(inv.party_id)}</td>
                  <td className={tdNumCls}>{formatRs(inv.bill_total)}</td>
                  <td className={tdNumCls}>{formatRs(inv.paid_amount)}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(inv.remaining_balance)}</td>
                  <td className="py-2 pr-3">
                    <EditBillModal
                      data={editFor(inv).data}
                      edit={editFor(inv).edit}
                      buttonClassName="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-gray-100"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}
