// Vendors list (Smart View pattern): the suppliers the business
// buys goods from. A vendor is linked to a bill from the New Bill
// form; the bill's vendor cost is the sum of its lines' purchase
// values, and vendor payments count against it. Like parties,
// each vendor carries an opening balance, and the closing balance
// (payable) is opening + total purchases − paid. Totals are
// computed here from the bills and the active vendor payments.

import Link from "next/link";
import { getAllVendors, getInvoiceItems, getInvoices, getVendorPayments } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { vendorClosingBalance, vendorTotals } from "@/lib/vendor-math";
import { payableVendors } from "@/lib/list-exports";
import { AddVendorModal, DeleteVendorButton, EditVendorModal, ReactivateVendorButton } from "./forms";
import { btnSecondary } from "@/components/form-styles";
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

export default async function VendorsPage() {
  // Every vendor, active and deactivated: a deactivated vendor
  // stays on the list (marked Deactivated) so it can be
  // reactivated. Only active vendors are offered on new bills.
  const [vendors, invoices, items, payments] = await Promise.all([
    getAllVendors(),
    getInvoices(),
    getInvoiceItems(),
    getVendorPayments(),
  ]);

  // One shared formula for the list and the Excel export, so the
  // two can never disagree (see lib/vendor-math.ts).
  const totalsByVendor = vendorTotals(invoices, items, payments);

  // Payments Payable: suppliers the business still has to pay
  // (closing balance above 0, opening balance included), largest
  // amount first — the same list the Payable export carries.
  const payable = payableVendors(vendors, totalsByVendor);
  const totalPayable = payable.reduce((sum, p) => sum + p.closing, 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Vendors (Payable)</h1>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/vendors/export"
            className={btnSecondary}
            title="Downloads every vendor with opening balance, total purchases, paid and closing balance as an Excel sheet"
          >
            Export Excel
          </a>
          <AddVendorModal />
        </div>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {vendors.length} vendor{vendors.length === 1 ? "" : "s"}. Vendors are the
        suppliers the business buys goods from. Add a vendor here, then link it
        to a bill from the New Bill form. Closing Balance (Payable) = Opening
        Balance + Total Purchases − Paid. A deactivated vendor stays here
        marked Deactivated — reactivate it to use it on new bills again.
      </p>

      {vendors.length === 0 ? (
        <div className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          <p className="text-sm text-gray-700">No vendors yet.</p>
          <div className="mt-3">
            <AddVendorModal />
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
          {/* Phones: one card per vendor. */}
          <div className={`${cardListCls} mt-0`}>
            {vendors.map((v) => {
              const totals = totalsByVendor.get(v.id) ?? { cost: 0, paid: 0, records: 0 };
              const closing = vendorClosingBalance(v.opening_balance, totals);
              return (
                <div key={v.id} className={`${cardCls} ${!v.is_active ? "opacity-60" : ""}`}>
                  <p className={cardTitleCls}>
                    <Link prefetch={false} href={`/vendors/${v.id}`} className="text-[#023f30] underline">
                      {v.name}
                    </Link>
                    {!v.is_active && (
                      <span className="ml-2 text-sm font-normal text-gray-500">Deactivated</span>
                    )}
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Company</span>
                    <span className={cardValueCls}>{v.company_name ?? "—"}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Phone</span>
                    <span className={cardValueCls}>{v.phone ?? "—"}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Opening Balance</span>
                    <span className={cardValueCls}>{formatRs(v.opening_balance)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Total Purchases</span>
                    <span className={cardValueCls}>{formatRs(totals.cost)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Paid</span>
                    <span className={cardValueCls}>{formatRs(totals.paid)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Closing (Payable)</span>
                    <span className={cardValueCls}>{formatRs(closing)}</span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Bills</span>
                    <span className={cardValueCls}>{totals.records}</span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <EditVendorModal vendor={v} />
                    {v.is_active ? (
                      <DeleteVendorButton vendor={v} />
                    ) : (
                      <ReactivateVendorButton vendor={v} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className={`${tableWrapCls} mt-0`}>
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Name</th>
                <th className={thCls}>Company</th>
                <th className={thCls}>Phone</th>
                <th className={thNumCls}>Opening Balance</th>
                <th className={thNumCls}>Total Purchases</th>
                <th className={thNumCls}>Paid</th>
                <th className={thNumCls}>Closing Balance (Payable)</th>
                <th className={thNumCls}>Bills</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => {
                const totals = totalsByVendor.get(v.id) ?? { cost: 0, paid: 0, records: 0 };
                const closing = vendorClosingBalance(v.opening_balance, totals);
                return (
                  <tr key={v.id} className={`${rowCls} ${!v.is_active ? "opacity-60" : ""}`}>
                    <td className="py-2 pr-3 font-semibold">
                      <Link prefetch={false} href={`/vendors/${v.id}`} className="text-[#023f30] underline">
                        {v.name}
                      </Link>
                      {!v.is_active && (
                        <span className="ml-2 font-normal text-gray-500">Deactivated</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{v.company_name ?? "—"}</td>
                    <td className="py-2 pr-3">{v.phone ?? "—"}</td>
                    <td className={tdNumCls}>{formatRs(v.opening_balance)}</td>
                    <td className={tdNumCls}>{formatRs(totals.cost)}</td>
                    <td className={tdNumCls}>{formatRs(totals.paid)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(closing)}</td>
                    <td className={tdNumCls}>{totals.records}</td>
                    <td className="py-2 pr-3">
                      <div className="flex gap-2">
                        <EditVendorModal vendor={v} />
                        {v.is_active ? (
                          <DeleteVendorButton vendor={v} />
                        ) : (
                          <ReactivateVendorButton vendor={v} />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-black">Payments Payable</h2>
          <a
            href="/api/vendors/export?payable=1"
            className={btnSecondary}
            title="Downloads this list as an Excel sheet"
          >
            Download Excel
          </a>
        </div>
        <p className="mt-1 text-sm text-gray-600">
          Suppliers whose payments are still to be made (closing balance,
          opening balance included), largest amount first.
        </p>
        {payable.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No payments payable — every supplier is fully paid.
          </p>
        ) : (
          <>
          <div className={cardListCls}>
            {payable.map((p) => (
              <div key={p.vendor.id} className={cardCls}>
                <p className={cardTitleCls}>
                  <Link prefetch={false} href={`/vendors/${p.vendor.id}`} className="text-[#023f30] underline">
                    {p.vendor.name}
                  </Link>
                  {!p.vendor.is_active && (
                    <span className="ml-2 text-sm font-normal text-gray-500">Deactivated</span>
                  )}
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Company</span>
                  <span className={cardValueCls}>{p.vendor.company_name ?? "—"}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Phone</span>
                  <span className={cardValueCls}>{p.vendor.phone ?? "—"}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Opening Balance</span>
                  <span className={cardValueCls}>{formatRs(p.vendor.opening_balance)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Total Purchases</span>
                  <span className={cardValueCls}>{formatRs(p.totals.cost)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Paid</span>
                  <span className={cardValueCls}>{formatRs(p.totals.paid)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Amount Payable</span>
                  <span className={cardValueCls}>{formatRs(p.closing)}</span>
                </p>
                <p className={cardRowCls}>
                  <span className={cardLabelCls}>Bills</span>
                  <span className={cardValueCls}>{p.totals.records}</span>
                </p>
              </div>
            ))}
            <p className="px-1 text-sm font-bold text-black">
              Total ({payable.length} supplier{payable.length === 1 ? "" : "s"}):{" "}
              {formatRs(totalPayable)}
            </p>
          </div>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Supplier</th>
                  <th className={thCls}>Company</th>
                  <th className={thCls}>Phone</th>
                  <th className={thNumCls}>Opening Balance</th>
                  <th className={thNumCls}>Total Purchases</th>
                  <th className={thNumCls}>Paid</th>
                  <th className={thNumCls}>Amount Payable</th>
                  <th className={thNumCls}>Bills</th>
                </tr>
              </thead>
              <tbody>
                {payable.map((p) => (
                  <tr key={p.vendor.id} className={rowCls}>
                    <td className="py-2 pr-3 font-semibold">
                      <Link prefetch={false} href={`/vendors/${p.vendor.id}`} className="text-[#023f30] underline">
                        {p.vendor.name}
                      </Link>
                      {!p.vendor.is_active && (
                        <span className="ml-2 font-normal text-gray-500">Deactivated</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{p.vendor.company_name ?? "—"}</td>
                    <td className="py-2 pr-3">{p.vendor.phone ?? "—"}</td>
                    <td className={tdNumCls}>{formatRs(p.vendor.opening_balance)}</td>
                    <td className={tdNumCls}>{formatRs(p.totals.cost)}</td>
                    <td className={tdNumCls}>{formatRs(p.totals.paid)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>
                      {formatRs(p.closing)}
                    </td>
                    <td className={tdNumCls}>{p.totals.records}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-black">
                  <td className="py-2 pr-3">
                    Total ({payable.length} supplier{payable.length === 1 ? "" : "s"})
                  </td>
                  <td className="py-2 pr-3"></td>
                  <td className="py-2 pr-3"></td>
                  <td className={tdNumCls}>
                    {formatRs(payable.reduce((sum, p) => sum + p.vendor.opening_balance, 0))}
                  </td>
                  <td className={tdNumCls}>
                    {formatRs(payable.reduce((sum, p) => sum + p.totals.cost, 0))}
                  </td>
                  <td className={tdNumCls}>
                    {formatRs(payable.reduce((sum, p) => sum + p.totals.paid, 0))}
                  </td>
                  <td className={tdNumCls}>{formatRs(totalPayable)}</td>
                  <td className={tdNumCls}>
                    {payable.reduce((sum, p) => sum + p.totals.records, 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
      </section>
    </div>
  );
}
