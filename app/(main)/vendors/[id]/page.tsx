// Vendor detail (Smart View pattern): balance cards (opening,
// purchases, paid, closing payable — like the party detail), edit
// + delete, a "Record Payment" modal that pays the vendor against
// their balance (opening/old dues, no bill), the bills bought from
// this vendor with their purchase value, paid, pending and profit,
// the vendor ledger (opening → bills/payments → closing, derived
// like the party ledger), a "Record vendor payment" section that
// pays one bill with pending > 0, and the vendor payment history
// with voided rows struck through.

import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getAllVendors,
  getInvoiceItems,
  getInvoices,
  getParties,
  getProducts,
  getSettings,
  getVendorPayments,
} from "@/lib/db";
import { availableStockMap, nextInvoiceNo, partyOutstandingRows } from "@/lib/calc";
import { deleteInvoiceAction } from "@/app/actions/invoices";
import { DeleteBillButton } from "../../sales/[id]/buttons";
import { EditBillModal } from "../../sales/form";
import { buildEditBillData } from "../../sales/edit-bill-data";
import { formatRs } from "@/lib/money";
import {
  buildVendorLedger,
  vendorClosingBalance,
  vendorTotals,
} from "@/lib/vendor-math";
import {
  DeleteVendorButton,
  EditVendorModal,
  ReactivateVendorButton,
  RecordPaymentModal,
  VendorRecordPaymentForm,
  VoidVendorPaymentButton,
  BackToVendorsLink,
  EditVendorPaymentModal,
  type PayableBill,
} from "../forms";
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
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
      {children}
    </section>
  );
}

export default async function VendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Every vendor, not just active ones: a deactivated vendor's
  // detail page must still open (its bills and payment history
  // stay), with a Reactivate button instead of Delete.
  const [vendors, invoices, items, payments, parties, products, settings, stockMap, outstanding] =
    await Promise.all([
      getAllVendors(),
      getInvoices(),
      getInvoiceItems(),
      getVendorPayments(),
      getParties(),
      getProducts(),
      getSettings(),
      availableStockMap(),
      partyOutstandingRows(),
    ]);
  const vendor = vendors.find((v) => v.id === id);
  if (!vendor) notFound();

  const partyName = (partyId: string) =>
    parties.find((p) => p.id === partyId)?.name ?? "Unknown party";
  const invoiceById = new Map(invoices.map((i) => [i.id, i] as const));

  const myBills = invoices
    .filter((inv) => inv.vendor_id === id)
    .sort((a, b) =>
      a.date === b.date ? b.created_at.localeCompare(a.created_at) : b.date.localeCompare(a.date),
    );

  const costByInvoice = new Map<string, number>();
  for (const it of items) {
    costByInvoice.set(
      it.invoice_id,
      (costByInvoice.get(it.invoice_id) ?? 0) + it.qty * it.purchase_rate_at_sale,
    );
  }
  const paidByInvoice = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "active") continue;
    // Standalone payments (no bill) belong to no bill row; they
    // count in the balance cards and ledger via the shared totals.
    if (!p.invoice_id) continue;
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + p.amount);
  }

  const billRows = myBills.map((inv) => {
    const cost = costByInvoice.get(inv.id) ?? 0;
    const paid = paidByInvoice.get(inv.id) ?? 0;
    return {
      invoice: inv,
      cost,
      paid,
      pending: Math.max(0, cost - paid),
      profit: inv.bill_total - cost,
    };
  });
  const balances: Record<string, number> = {};
  for (const r of outstanding) balances[r.party.id] = r.balance;
  const editFor = (inv: (typeof billRows)[number]["invoice"]) =>
    buildEditBillData({
      invoice: inv,
      items,
      parties,
      products,
      vendors,
      stockMap,
      balances,
      nextInvoiceNo: nextInvoiceNo(settings.invoice_prefix, invoices, settings.last_invoice_no ?? 0),
    });

  const totalCost = billRows.reduce((s, r) => s + r.cost, 0);
  const totalPaid = billRows.reduce((s, r) => s + r.paid, 0);
  const totalPending = billRows.reduce((s, r) => s + r.pending, 0);

  // Closing balance (payable) from the same shared formula as the
  // Vendors list: opening + purchases − paid.
  const totals =
    vendorTotals(invoices, items, payments).get(id) ??
    { cost: 0, paid: 0, records: 0 };
  const closingBalance = vendorClosingBalance(vendor.opening_balance, totals);

  // Vendor ledger: opening → bills/payments → closing, derived
  // like the party ledger so it can never drift from the records.
  const ledger = buildVendorLedger(
    vendor.opening_balance,
    vendor.created_at.slice(0, 10),
    myBills.map((inv) => ({
      date: inv.date,
      created_at: inv.created_at,
      invoice_no: inv.invoice_no,
      cost: costByInvoice.get(inv.id) ?? 0,
    })),
    payments
      .filter((p) => p.vendor_id === id)
      .map((p) => ({
        payment_date: p.payment_date,
        created_at: p.created_at,
        amount: p.amount,
        status: p.status,
        invoice_no: p.invoice_id
          ? (invoiceById.get(p.invoice_id)?.invoice_no ?? null)
          : null,
      })),
  );

  const payableBills: PayableBill[] = billRows
    .filter((r) => r.pending > 0)
    .map((r) => ({
      id: r.invoice.id,
      label: `${r.invoice.invoice_no} — ${partyName(r.invoice.party_id)}`,
      date: r.invoice.date,
      pending: r.pending,
    }));

  const myPayments = payments
    .filter((p) => p.vendor_id === id)
    .sort((a, b) =>
      a.payment_date === b.payment_date
        ? b.created_at.localeCompare(a.created_at)
        : b.payment_date.localeCompare(a.payment_date),
    );

  return (
    <div>
      <BackToVendorsLink />

      <h1 className="mt-3 text-2xl font-bold text-black">
        {vendor.name}
        {!vendor.is_active && (
          <span className="ml-2 text-base font-normal text-gray-500">Deactivated</span>
        )}
      </h1>
      <p className="mt-1 text-sm text-gray-600">
        {vendor.company_name ?? "No company name"}
        {vendor.phone ? ` — ${vendor.phone}` : ""}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-gray-600">Opening Balance</h2>
          <p className="mt-2 text-3xl font-bold text-black">{formatRs(vendor.opening_balance)}</p>
          <p className="mt-1 text-sm text-gray-600">
            Already owed before the first bill here.
          </p>
        </div>
        <div className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-gray-600">Total Purchases</h2>
          <p className="mt-2 text-3xl font-bold text-black">{formatRs(totalCost)}</p>
          <p className="mt-1 text-sm text-gray-600">
            Goods bought from this vendor on bills.
          </p>
        </div>
        <div className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-gray-600">Total Paid</h2>
          <p className="mt-2 text-3xl font-bold text-black">{formatRs(totals.paid)}</p>
          <p className="mt-1 text-sm text-gray-600">
            Bill payments and payments against the balance.
          </p>
        </div>
        <div className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-gray-600">Closing Balance (Payable)</h2>
          <p className="mt-2 text-3xl font-bold text-black">{formatRs(closingBalance)}</p>
          <p className="mt-1 text-sm text-gray-600">
            Opening + purchases − paid. Still owed to this vendor.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <RecordPaymentModal
          vendorId={vendor.id}
          vendorName={vendor.name}
          closingBalance={closingBalance}
        />
        <EditVendorModal vendor={vendor} />
        {vendor.is_active ? (
          <DeleteVendorButton vendor={vendor} />
        ) : (
          <ReactivateVendorButton vendor={vendor} />
        )}
      </div>

      <Section title="Bills bought from this vendor">
        {billRows.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No bills linked to this vendor yet.</p>
        ) : (
          <>
          <div className={cardListCls}>
            {billRows.map((r) => (
              <div key={r.invoice.id} className={cardCls}>
                <p className={cardTitleCls}>
                  <Link prefetch={false} href={`/sales/${r.invoice.id}`} className="text-[#023f30] underline">
                    {r.invoice.invoice_no}
                  </Link>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Date</span>
                  <span className={cardValueCls}>{r.invoice.date}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Party</span>
                  <span className="text-right font-semibold break-words text-black">
                    {partyName(r.invoice.party_id)}
                  </span>
                </p>
                {r.invoice.vendor_reference ? (
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Vendor ref.</span>
                    <span className={cardValueCls}>{r.invoice.vendor_reference}</span>
                  </p>
                ) : null}
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Sale total</span>
                  <span className={cardValueCls}>{formatRs(r.invoice.bill_total)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Purchase</span>
                  <span className={cardValueCls}>{formatRs(r.cost)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Paid</span>
                  <span className={cardValueCls}>{formatRs(r.paid)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Pending</span>
                  <span className={cardValueCls}>{formatRs(r.pending)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Profit</span>
                  <span className={cardValueCls}>{formatRs(r.profit)}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <EditBillModal
                    data={editFor(r.invoice).data}
                    edit={editFor(r.invoice).edit}
                    buttonClassName="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-gray-100"
                  />
                  <form action={deleteInvoiceAction}>
                    <input type="hidden" name="id" value={r.invoice.id} />
                    <DeleteBillButton invoiceNo={r.invoice.invoice_no} />
                  </form>
                </div>
              </div>
            ))}
            <p className="px-1 text-sm font-bold text-black">
              Total ({billRows.length} bill{billRows.length === 1 ? "" : "s"}): Purchase{" "}
              {formatRs(totalCost)} · Paid {formatRs(totalPaid)} · Pending {formatRs(totalPending)}
            </p>
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Bill</th>
                  <th className={thCls}>Party</th>
                  <th className={thCls}>Vendor ref.</th>
                  <th className={thNumCls}>Sale total</th>
                  <th className={thNumCls}>Purchase</th>
                  <th className={thNumCls}>Paid</th>
                  <th className={thNumCls}>Pending</th>
                  <th className={thNumCls}>Profit</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {billRows.map((r) => (
                  <tr key={r.invoice.id} className={rowCls}>
                    <td className="py-2 pr-3">{r.invoice.date}</td>
                    <td className="py-2 pr-3 font-semibold">
                      <Link prefetch={false}
                        href={`/sales/${r.invoice.id}`}
                        className="text-[#023f30] underline"
                      >
                        {r.invoice.invoice_no}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">{partyName(r.invoice.party_id)}</td>
                    <td className="py-2 pr-3">{r.invoice.vendor_reference ?? "—"}</td>
                    <td className={tdNumCls}>{formatRs(r.invoice.bill_total)}</td>
                    <td className={tdNumCls}>{formatRs(r.cost)}</td>
                    <td className={tdNumCls}>{formatRs(r.paid)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>
                      {formatRs(r.pending)}
                    </td>
                    <td className={tdNumCls}>{formatRs(r.profit)}</td>
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap gap-2">
                        <EditBillModal
                          data={editFor(r.invoice).data}
                          edit={editFor(r.invoice).edit}
                          buttonClassName="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-black hover:bg-gray-100"
                        />
                        <form action={deleteInvoiceAction}>
                          <input type="hidden" name="id" value={r.invoice.id} />
                          <DeleteBillButton invoiceNo={r.invoice.invoice_no} />
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="font-bold text-black">
                  <td colSpan={4} className="py-2 pr-3">
                    Total ({billRows.length} bill{billRows.length === 1 ? "" : "s"})
                  </td>
                  <td className={tdNumCls}>
                    {formatRs(billRows.reduce((s, r) => s + r.invoice.bill_total, 0))}
                  </td>
                  <td className={tdNumCls}>{formatRs(totalCost)}</td>
                  <td className={tdNumCls}>{formatRs(totalPaid)}</td>
                  <td className={tdNumCls}>{formatRs(totalPending)}</td>
                  <td className={tdNumCls}>
                    {formatRs(billRows.reduce((s, r) => s + r.profit, 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          </>
        )}
      </Section>

      <Section title="Vendor Ledger">
        <p className="mt-1 text-sm text-gray-600">
          Opening balance, then every bill bought from this vendor and every
          payment made, oldest first. The last balance is the closing balance
          (payable).
        </p>
        <div className={cardListCls}>
          {ledger.map((row, i) => (
            <div key={i} className={cardCls}>
              <p className={cardTitleCls}>{row.description}</p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Date</span>
                <span className={cardValueCls}>{row.date}</span>
              </p>
              {row.purchase > 0 ? (
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Purchase (Bill)</span>
                  <span className={cardValueCls}>{formatRs(row.purchase)}</span>
                </p>
              ) : null}
              {row.payment > 0 ? (
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Payment</span>
                  <span className={cardValueCls}>{formatRs(row.payment)}</span>
                </p>
              ) : null}
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Running Balance (Payable)</span>
                <span className={cardValueCls}>{formatRs(row.balance)}</span>
              </p>
            </div>
          ))}
          <p className="px-1 text-sm font-bold text-black">
            Closing Balance (Payable): {formatRs(closingBalance)}
          </p>
        </div>
        <div className={tableWrapCls}>
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Date</th>
                <th className={thCls}>Description</th>
                <th className={thNumCls}>Purchase (Bill)</th>
                <th className={thNumCls}>Payment</th>
                <th className={thNumCls}>Running Balance (Payable)</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((row, i) => (
                <tr key={i} className={rowCls}>
                  <td className="py-2 pr-3">{row.date}</td>
                  <td className="py-2 pr-3">{row.description}</td>
                  <td className={tdNumCls}>{row.purchase > 0 ? formatRs(row.purchase) : "—"}</td>
                  <td className={tdNumCls}>{row.payment > 0 ? formatRs(row.payment) : "—"}</td>
                  <td className={`${tdNumCls} font-semibold text-black`}>
                    {formatRs(row.balance)}
                  </td>
                </tr>
              ))}
              <tr className="font-bold text-black">
                <td colSpan={4} className="py-2 pr-3">
                  Closing Balance (Payable)
                </td>
                <td className={tdNumCls}>{formatRs(closingBalance)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Record vendor payment">
        <p className="mt-1 text-sm text-gray-600">
          Pay against one bill below. To pay opening or old dues with no
          bill, use the Record Payment button above.
        </p>
        {payableBills.length === 0 && closingBalance > 0 && (
          <p className="mt-3 text-sm text-gray-600">
            Every bill for this vendor is fully paid. The remaining{" "}
            {formatRs(closingBalance)} is the opening/old balance — pay it
            with the Record Payment button above.
          </p>
        )}
        <div className="mt-3">
          <VendorRecordPaymentForm vendorId={vendor.id} bills={payableBills} />
        </div>
      </Section>

      <Section title="Vendor payment history">
        {myPayments.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No vendor payments yet.</p>
        ) : (
          <>
          <div className={cardListCls}>
            {myPayments.map((p) => {
              const inv = p.invoice_id ? invoiceById.get(p.invoice_id) : undefined;
              const voided = p.status === "voided";
              return (
                <div key={p.id} className={`${cardCls} ${voided ? "line-through opacity-60" : ""}`}>
                  <p className={cardTitleCls}>{formatRs(p.amount)}</p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Date</span>
                    <span className={cardValueCls}>{p.payment_date}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Bill</span>
                    <span className="text-right font-semibold break-words text-black">
                      {inv ? (
                        <Link prefetch={false} href={`/sales/${inv.id}`} className="text-[#023f30] underline">
                          {inv.invoice_no} — {partyName(inv.party_id)}
                        </Link>
                      ) : p.invoice_id ? (
                        "—"
                      ) : (
                        "No bill"
                      )}
                    </span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Method</span>
                    <span className={cardValueCls}>{p.method ?? "—"}</span>
                  </p>
                  {p.reference ? (
                    <p className={cardRowCls}>
                      <span className={cardLabelCls}>Reference</span>
                      <span className="text-right font-semibold break-all text-black">{p.reference}</span>
                    </p>
                  ) : null}
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Status</span>
                    <span className={cardValueCls}>
                      {voided ? `Voided${p.void_reason ? ` — ${p.void_reason}` : ""}` : "Active"}
                    </span>
                  </p>
                  {!voided && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <EditVendorPaymentModal payment={p} />
                      <VoidVendorPaymentButton paymentId={p.id} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Bill</th>
                  <th className={thNumCls}>Amount</th>
                  <th className={thCls}>Method</th>
                  <th className={thCls}>Reference</th>
                  <th className={thCls}>Status</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {myPayments.map((p) => {
                  const inv = p.invoice_id ? invoiceById.get(p.invoice_id) : undefined;
                  const voided = p.status === "voided";
                  return (
                    <tr
                      key={p.id}
                      className={`${rowCls} ${voided ? "line-through opacity-60" : ""}`}
                    >
                      <td className="py-2 pr-3">{p.payment_date}</td>
                      <td className="py-2 pr-3">
                        {inv ? (
                          <Link prefetch={false} href={`/sales/${inv.id}`} className="text-[#023f30] underline">
                            {inv.invoice_no} — {partyName(inv.party_id)}
                          </Link>
                        ) : p.invoice_id ? (
                          "—"
                        ) : (
                          "No bill"
                        )}
                      </td>
                      <td className={tdNumCls}>{formatRs(p.amount)}</td>
                      <td className="py-2 pr-3">{p.method ?? "—"}</td>
                      <td className="py-2 pr-3">{p.reference ?? "—"}</td>
                      <td className="py-2 pr-3">
                        {voided
                          ? `Voided${p.void_reason ? ` — ${p.void_reason}` : ""}`
                          : "Active"}
                      </td>
                      <td className="py-2 pr-3">
                        {!voided && (
                          <div className="flex flex-wrap gap-2">
                            <EditVendorPaymentModal payment={p} />
                            <VoidVendorPaymentButton paymentId={p.id} />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Section>
    </div>
  );
}
