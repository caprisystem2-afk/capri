// Stock Sheet export (GET /api/stock/sheet).
// Returns a real .xlsx file with one "Stock Sheet" sheet: business
// name, title and date, then every active product with its
// available quantity and low-stock status, plus a Total row. This
// is the printable stock report — separate from /api/stock/export,
// which stays the import template. Signed-in users only.

import * as XLSX from "xlsx";
import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { availableStockMap } from "@/lib/calc";
import { getProducts, getSettings } from "@/lib/db";
import { todayISO } from "@/lib/money";
import { buildStockSheetWorkbook } from "@/lib/list-exports";

/** "2026-12-04" → "04 Dec 2026" (Pakistan time). */
function dateLabel(): string {
  return new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  });
}

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const [products, stockMap, settings] = await Promise.all([
    getProducts(),
    availableStockMap(),
    getSettings(),
  ]);
  const workbook = buildStockSheetWorkbook(
    products,
    stockMap,
    settings.business_name,
    dateLabel(),
  );
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="capri-stock-sheet-${todayISO()}.xlsx"`,
    },
  });
}
