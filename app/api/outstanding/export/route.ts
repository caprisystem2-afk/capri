// Outstanding Excel export (GET /api/outstanding/export).
// Returns a real .xlsx file with one "Outstanding" sheet: every
// party with balance > 0, largest balance first, with a Total row —
// the same list the Outstanding report shows by default. Signed-in
// users only, same as the stock export.

import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { partyOutstandingRows } from "@/lib/calc";
import { todayISO } from "@/lib/money";
import { buildOutstandingExportWorkbook } from "@/lib/list-exports";

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const rows = await partyOutstandingRows();
  const workbook = buildOutstandingExportWorkbook(rows);
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="capri-outstanding-${todayISO()}.xlsx"`,
    },
  });
}
