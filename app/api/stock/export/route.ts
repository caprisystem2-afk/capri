// Stock Excel export (GET /api/stock/export).
// Returns a real .xlsx file with one "Products" sheet: the same
// columns the import reads, so the export doubles as the import
// template — on an empty system it returns headers only.
// Signed-in users only, same as the backup route.

import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { availableStockMap } from "@/lib/calc";
import { getProducts } from "@/lib/db";
import { todayISO } from "@/lib/money";
import { buildExportWorkbook } from "@/lib/stock-excel";

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const [products, stockMap] = await Promise.all([
    getProducts(),
    availableStockMap(),
  ]);
  const workbook = buildExportWorkbook(products, stockMap);
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="capri-stock-${todayISO()}.xlsx"`,
    },
  });
}
