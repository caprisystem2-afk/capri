// Manual backup download (Brief section 7.2, Phase 3).
// GET /api/backup returns ONE JSON file with every data table, the
// backup format version and the export date. Signed-in admin only.
// There is no automatic daily backup — the user downloads a backup
// from Settings whenever they want one. Data comes from Supabase
// (lib/db.ts); rows carry organization_id and created_at from
// Postgres, which is fine — the format stays version 1.

import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import {
  getExpenseCategories,
  getExpenses,
  getInvoiceItems,
  getInvoices,
  getParties,
  getPayments,
  getProducts,
  getSettings,
  getStockMovements,
} from "@/lib/db";
import { todayISO } from "@/lib/money";
import { BACKUP_FORMAT, BACKUP_VERSION } from "@/lib/backup";

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const [
    products,
    stockMovements,
    parties,
    invoices,
    invoiceItems,
    payments,
    expenseCategories,
    expenses,
    settings,
  ] = await Promise.all([
    getProducts(),
    getStockMovements(),
    getParties(),
    getInvoices(),
    getInvoiceItems(),
    getPayments(),
    getExpenseCategories(),
    getExpenses(),
    getSettings(),
  ]);

  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: new Date().toISOString(),
    data: {
      products,
      stock_movements: stockMovements,
      parties,
      invoices,
      invoice_items: invoiceItems,
      payments,
      expense_categories: expenseCategories,
      expenses,
      settings,
    },
  };

  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="trading-stock-backup-${todayISO()}.json"`,
    },
  });
}
