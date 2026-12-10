// Invoice view + print (Brief section 3, module 03). Shows the business
// header from settings, the items, and the balance block (Previous
// Balance, New Bill, Total Balance, Received Payment, Remaining Balance).
// The bill is a snapshot: rates and balances were stored when the bill
// was saved, so later changes never alter it. Print uses window.print()
// with the A4 print CSS in app/globals.css (sidebar and top bar hidden).

import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllVendors, getInvoiceItems, getInvoices, getParties, getProducts, getSettings } from "@/lib/db";
import { availableStockMap, nextInvoiceNo, partyOutstandingRows } from "@/lib/calc";
import { EditBillModal } from "../form";
import { buildEditBillData } from "../edit-bill-data";
import { formatRs } from "@/lib/money";
import { deleteInvoiceAction } from "@/app/actions/invoices";
import { PrintButton, DeleteBillButton } from "./buttons";
import {
  cardCls,
  cardLabelCls,
  cardRowCls,
  cardTitleCls,
  cardValueCls,
  headRowCls,
  rowCls,
  tableCls,
  tdNumCls,
  thCls,
  thNumCls,
} from "@/components/table-styles";

export const dynamic = "force-dynamic";

export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Vendors are read unfiltered: a bill keeps showing its
  // vendor's name even after the vendor is deactivated.
  const [invoices, items, products, parties, settings, vendors] = await Promise.all([
    getInvoices(),
    getInvoiceItems(),
    getProducts(),
    getParties(),
    getSettings(),
    getAllVendors(),
  ]);
  const invoice = invoices.find((i) => i.id === id);
  if (!invoice) notFound();
  const party = parties.find((p) => p.id === invoice.party_id);
  const vendor = invoice.vendor_id
    ? vendors.find((v) => v.id === invoice.vendor_id)
    : undefined;
  const lines = items.filter((it) => it.invoice_id === id);
  const productName = (pid: string) => {
    const p = products.find((pr) => pr.id === pid);
    return p ? `${p.name}${p.code ? ` (${p.code})` : ""}` : "Unknown product";
  };
  const productUnit = (pid: string) => products.find((pr) => pr.id === pid)?.unit ?? "";

  const totalBalance = invoice.previous_balance + invoice.bill_total;

  // Edit Bill modal data (same pickers as New Bill, pre-filled).
  const [stockMap, outstanding] = await Promise.all([
    availableStockMap(),
    partyOutstandingRows(),
  ]);
  const balances: Record<string, number> = {};
  for (const r of outstanding) balances[r.party.id] = r.balance;
  const editBill = buildEditBillData({
    invoice,
    items,
    parties,
    products,
    vendors,
    stockMap,
    balances,
    nextInvoiceNo: nextInvoiceNo(settings.invoice_prefix, invoices, settings.last_invoice_no ?? 0),
  });

  return (
    <div>
      <p className="text-sm print:hidden">
        <Link prefetch={false} href="/sales" className="text-[#023f30] underline">
          ← Back to Sales &amp; Billing
        </Link>
      </p>

      <div className="mx-auto mt-4 max-w-3xl rounded border border-[#cfe3d8] bg-white p-4 sm:p-6 print:p-6">
        {/* Business header */}
        <div className="border-b-2 border-[#023f30] pb-4 text-center">
          <h1 className="text-2xl font-bold text-black">{settings.business_name}</h1>
          {settings.address && <p className="mt-1 text-sm text-gray-700">{settings.address}</p>}
          {settings.phone && <p className="text-sm text-gray-700">Phone: {settings.phone}</p>}
          <p className="mt-2 text-lg font-bold text-black">SALES INVOICE</p>
        </div>

        {/* Invoice meta */}
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <p>
              <span className="font-semibold text-black">Invoice No.: </span>
              {invoice.invoice_no}
            </p>
            <p>
              <span className="font-semibold text-black">Date: </span>
              {invoice.date}
            </p>
          </div>
          <div>
            <p>
              <span className="font-semibold text-black">Party: </span>
              {party?.name ?? "Unknown party"}
            </p>
            {party?.phone && (
              <p>
                <span className="font-semibold text-black">Phone: </span>
                {party.phone}
              </p>
            )}
            {party?.address && <p>{party.address}</p>}
            {vendor && (
              <p>
                <span className="font-semibold text-black">Vendor: </span>
                {vendor.name}
                {invoice.vendor_reference ? ` (Ref: ${invoice.vendor_reference})` : ""}
              </p>
            )}
            {!vendor && invoice.vendor_reference && (
              <p>
                <span className="font-semibold text-black">Vendor Ref.: </span>
                {invoice.vendor_reference}
              </p>
            )}
          </div>
        </div>

        {/* Items — purchase value, line cost and line profit are
            per bill line: purchase value is the per-unit cost typed
            on the bill (stored as purchase_rate_at_sale), line cost
            is qty × purchase value, line profit is line total − cost. */}
        {/* Phones (screen only): one card per item line. The table
            below is what prints — cards are print:hidden and the
            table is print:block, so the A4 bill never changes. */}
        <div className="mt-3 flex flex-col gap-3 sm:hidden print:hidden">
          {lines.map((line, i) => (
            <div key={line.id} className={cardCls}>
              <p className={cardTitleCls}>
                {i + 1}. {productName(line.product_id)}
                {productUnit(line.product_id) ? ` (${productUnit(line.product_id)})` : ""}
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Qty</span>
                <span className={cardValueCls}>{line.qty.toLocaleString("en-US")}</span>
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Purchase Value</span>
                <span className={cardValueCls}>{formatRs(line.purchase_rate_at_sale)}</span>
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Rate</span>
                <span className={cardValueCls}>{formatRs(line.rate)}</span>
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Line Cost</span>
                <span className={cardValueCls}>{formatRs(line.qty * line.purchase_rate_at_sale)}</span>
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Line Profit</span>
                <span className={cardValueCls}>
                  {formatRs(line.line_total - line.qty * line.purchase_rate_at_sale)}
                </span>
              </p>
              <p className={cardRowCls}>
                <span className={cardLabelCls}>Line Total</span>
                <span className={cardValueCls}>{formatRs(line.line_total)}</span>
              </p>
            </div>
          ))}
        </div>
        <div className="mt-3 hidden overflow-x-auto sm:block print:block">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>#</th>
                <th className={thCls}>Product</th>
                <th className={thNumCls}>Qty</th>
                <th className={thNumCls}>Purchase Value</th>
                <th className={thNumCls}>Rate</th>
                <th className={thNumCls}>Line Cost</th>
                <th className={thNumCls}>Line Profit</th>
                <th className={thNumCls}>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={line.id} className={rowCls}>
                  <td className="py-2 pr-3">{i + 1}</td>
                  <td className="py-2 pr-3">
                    {productName(line.product_id)}
                    {productUnit(line.product_id) ? ` (${productUnit(line.product_id)})` : ""}
                  </td>
                  <td className={tdNumCls}>{line.qty.toLocaleString("en-US")}</td>
                  <td className={tdNumCls}>{formatRs(line.purchase_rate_at_sale)}</td>
                  <td className={tdNumCls}>{formatRs(line.rate)}</td>
                  <td className={tdNumCls}>{formatRs(line.qty * line.purchase_rate_at_sale)}</td>
                  <td className={tdNumCls}>
                    {formatRs(line.line_total - line.qty * line.purchase_rate_at_sale)}
                  </td>
                  <td className={`${tdNumCls} font-semibold text-black`}>
                    {formatRs(line.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Balance block */}
        <div className="ml-auto mt-3 w-full max-w-xs text-sm">
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span>Previous Balance</span>
            <span className="font-semibold text-black">{formatRs(invoice.previous_balance)}</span>
          </div>
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span>New Bill</span>
            <span className="font-semibold text-black">{formatRs(invoice.bill_total)}</span>
          </div>
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span>Total Balance</span>
            <span className="font-semibold text-black">{formatRs(totalBalance)}</span>
          </div>
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span>Received Payment</span>
            <span className="font-semibold text-black">{formatRs(invoice.paid_amount)}</span>
          </div>
          <div className="flex justify-between border-b border-gray-200 py-1">
            <span>Remaining Balance</span>
            <span className="font-semibold text-black">
              {invoice.remaining_balance < 0
                ? `Credit ${formatRs(-invoice.remaining_balance)}`
                : formatRs(invoice.remaining_balance)}
            </span>
          </div>
        </div>

        {/* Signatures */}
        <div className="mt-10 flex justify-between text-sm text-gray-700">
          <p>___________________<br />Customer Signature</p>
          <p>___________________<br />Authorised Signature</p>
        </div>
      </div>

      {/* Actions — never printed */}
      <div className="mx-auto mt-4 flex max-w-3xl flex-wrap gap-3 print:hidden">
        <PrintButton />
        <EditBillModal data={editBill.data} edit={editBill.edit} />
        <form action={deleteInvoiceAction}>
          <input type="hidden" name="id" value={invoice.id} />
          <DeleteBillButton invoiceNo={invoice.invoice_no} />
        </form>
      </div>
    </div>
  );
}
