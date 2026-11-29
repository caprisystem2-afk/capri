// Vendors Excel export (GET /api/vendors/export).
// Returns a real .xlsx file with one "Vendors" sheet: every vendor
// with total cost, total paid, total pending and bill count, plus a
// Total row — the same list the Vendors page shows. Signed-in users
// only, same as the stock export.

import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { getAllVendors, getInvoiceItems, getInvoices, getVendorPayments } from "@/lib/db";
import { todayISO } from "@/lib/money";
import { buildVendorsExportWorkbook } from "@/lib/list-exports";
import { vendorTotals } from "@/lib/vendor-math";

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const [vendors, invoices, items, payments] = await Promise.all([
    getAllVendors(),
    getInvoices(),
    getInvoiceItems(),
    getVendorPayments(),
  ]);
  const workbook = buildVendorsExportWorkbook(vendors, vendorTotals(invoices, items, payments));
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="capri-vendors-${todayISO()}.xlsx"`,
    },
  });
}
