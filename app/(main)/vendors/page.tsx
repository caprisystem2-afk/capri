// Vendors list (Smart View pattern): the suppliers the business
// buys goods from. A vendor is linked to a bill from the New Bill
// form; the bill's vendor cost is the sum of its lines' purchase
// values, and vendor payments count against it. Totals are computed
// here from the bills and the active vendor payments.

import Link from "next/link";
import { getAllVendors, getInvoiceItems, getInvoices, getVendorPayments } from "@/lib/db";
import { formatRs } from "@/lib/money";
import { AddVendorModal, DeleteVendorButton, EditVendorModal, ReactivateVendorButton } from "./forms";
import { headRowCls, rowCls, tableCls, tdNumCls, thCls, thNumCls } from "@/components/table-styles";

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

  // Vendor cost of a bill = sum of qty × per-unit purchase value
  // over its lines (stored as purchase_rate_at_sale).
  const costByInvoice = new Map<string, number>();
  for (const it of items) {
    costByInvoice.set(
      it.invoice_id,
      (costByInvoice.get(it.invoice_id) ?? 0) + it.qty * it.purchase_rate_at_sale,
    );
  }

  const totalsByVendor = new Map<string, { cost: number; paid: number; records: number }>();
  for (const inv of invoices) {
    if (!inv.vendor_id) continue;
    const entry = totalsByVendor.get(inv.vendor_id) ?? { cost: 0, paid: 0, records: 0 };
    entry.cost += costByInvoice.get(inv.id) ?? 0;
    entry.records += 1;
    totalsByVendor.set(inv.vendor_id, entry);
  }
  for (const p of payments) {
    if (p.status !== "active") continue;
    const entry = totalsByVendor.get(p.vendor_id) ?? { cost: 0, paid: 0, records: 0 };
    entry.paid += p.amount;
    totalsByVendor.set(p.vendor_id, entry);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Vendors</h1>
        <AddVendorModal />
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {vendors.length} vendor{vendors.length === 1 ? "" : "s"}. Vendors are the
        suppliers the business buys goods from. Add a vendor here, then link it
        to a bill from the New Bill form. A deactivated vendor stays here
        marked Deactivated — reactivate it to use it on new bills again.
      </p>

      {vendors.length === 0 ? (
        <div className="mt-4 rounded border border-[#cfe3d8] bg-white p-5">
          <p className="text-sm text-gray-700">No vendors yet.</p>
          <div className="mt-3">
            <AddVendorModal />
          </div>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded border border-[#cfe3d8] bg-white p-5">
          <table className={tableCls}>
            <thead>
              <tr className={headRowCls}>
                <th className={thCls}>Name</th>
                <th className={thCls}>Company</th>
                <th className={thCls}>Phone</th>
                <th className={thNumCls}>Total cost</th>
                <th className={thNumCls}>Total paid</th>
                <th className={thNumCls}>Total pending</th>
                <th className={thNumCls}>Bills</th>
                <th className={thCls}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => {
                const totals = totalsByVendor.get(v.id) ?? { cost: 0, paid: 0, records: 0 };
                const pending = Math.max(0, totals.cost - totals.paid);
                return (
                  <tr key={v.id} className={`${rowCls} ${!v.is_active ? "opacity-60" : ""}`}>
                    <td className="py-2 pr-3 font-semibold">
                      <Link href={`/vendors/${v.id}`} className="text-[#023f30] underline">
                        {v.name}
                      </Link>
                      {!v.is_active && (
                        <span className="ml-2 font-normal text-gray-500">Deactivated</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{v.company_name ?? "—"}</td>
                    <td className="py-2 pr-3">{v.phone ?? "—"}</td>
                    <td className={tdNumCls}>{formatRs(totals.cost)}</td>
                    <td className={tdNumCls}>{formatRs(totals.paid)}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(pending)}</td>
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
      )}
    </div>
  );
}
