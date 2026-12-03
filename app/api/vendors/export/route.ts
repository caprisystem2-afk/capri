// Vendors Excel export (GET /api/vendors/export).
// Returns a real .xlsx file with one "Vendors" sheet: every vendor
// with total cost, total paid, total pending and bill count, plus a
// Total row — the same list the Vendors page shows. With
// ?payable=1 it returns the "Payable" sheet instead: only the
// vendors still owed money, largest amount first. Signed-in users
// only, same as the stock export.

import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { getAllVendors, getInvoiceItems, getInvoices, getVendorPayments } from "@/lib/db";
import { todayISO } from "@/lib/money";
import { buildPayableExportWorkbook, buildVendorsExportWorkbook } from "@/lib/list-exports";
import { vendorTotals } from "@/lib/vendor-math";

export async function GET(request: Request): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const payableOnly = new URL(request.url).searchParams.get("payable") === "1";

  const [vendors, invoices, items, payments] = await Promise.all([
    getAllVendors(),
    getInvoices(),
    getInvoiceItems(),
    getVendorPayments(),
  ]);
  const totals = vendorTotals(invoices, items, payments);
  const workbook = payableOnly
    ? buildPayableExportWorkbook(vendors, totals)
    : buildVendorsExportWorkbook(vendors, totals);
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const filename = payableOnly
    ? `capri-payable-${todayISO()}.xlsx`
    : `capri-vendors-${todayISO()}.xlsx`;

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
