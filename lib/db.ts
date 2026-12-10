// Server-side typed reads over Supabase — replaces lib/store.ts.
// Every query runs as the signed-in user through the anon key, so
// RLS (org_isolation policies) scopes it to the caller's
// organization automatically: no organization_id filter is needed
// on reads. Rows come back ordered by created_at, i.e. insertion
// order, exactly like the old JSON tables.
// Money is integer paisa, quantities are numbers, dates are
// YYYY-MM-DD strings — the same shapes as lib/types.ts.

import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type {
  DailyBank,
  DailyEntry,
  Expense,
  ExpenseCategory,
  Invoice,
  InvoiceItem,
  Party,
  Payment,
  Product,
  Settings,
  StockMovement,
  Vendor,
  VendorPayment,
} from "./types";

async function rows<T>(table: string): Promise<T[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as T[];
}

/** The caller's organization id, from their profiles row.
 *  Returns null only when the user genuinely has no profile
 *  linked (organization not set up yet). A database failure
 *  throws instead of masquerading as "no organization". */
export async function getOrganizationId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw new Error(userError.message);
  if (!user) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return (data as { organization_id: string | null }).organization_id;
}

export async function getProducts(): Promise<Product[]> {
  return rows<Product>("products");
}

/**
 * Stock movements, memoized per request (React cache()): the Stock
 * page reads this table twice in one render (the history list and
 * availableStockMap), and the two reads must agree. No action reads
 * movements after writing one in the same request, so the memo can
 * never go stale within a request; the next request re-reads.
 */
export const getStockMovements: () => Promise<StockMovement[]> = cache(
  async () => rows<StockMovement>("stock_movements"),
);

export async function getParties(): Promise<Party[]> {
  return rows<Party>("parties");
}

/** Vendors as stored before the opening_balance column existed
 *  come back without it (select * simply omits a missing column):
 *  treat a missing opening balance as 0 so the app keeps working
 *  on the live database until the column is added. */
function normalizeVendor(row: Vendor): Vendor {
  return { ...row, opening_balance: row.opening_balance ?? 0 };
}

/** Active vendors only: a deactivated vendor is hidden from the
 *  New Bill picker — deleting a vendor means "done with this
 *  vendor", never deleting history: old bills keep their vendor_id
 *  and the vendor row stays. The Vendors list and old bills use
 *  getAllVendors(), so a deactivated vendor can still be found
 *  and reactivated. */
export async function getVendors(): Promise<Vendor[]> {
  const vendors = (await rows<Vendor>("vendors")).map(normalizeVendor);
  return vendors.filter((v) => v.is_active);
}

/** Every vendor, active and deactivated. Use this wherever a name
 *  must still resolve after deactivation — old bills, the Vendors
 *  list (so a deactivated vendor can be reactivated) and backups,
 *  which must carry deactivated vendors too. Never use it for the
 *  New Bill picker: a deactivated vendor stays out of new bills. */
export async function getAllVendors(): Promise<Vendor[]> {
  return (await rows<Vendor>("vendors")).map(normalizeVendor);
}

export async function getVendorPayments(): Promise<VendorPayment[]> {
  return rows<VendorPayment>("vendor_payments");
}

export async function getInvoices(): Promise<Invoice[]> {
  return rows<Invoice>("invoices");
}

export async function getInvoiceItems(
  invoiceId?: string,
): Promise<InvoiceItem[]> {
  const supabase = await createClient();
  let query = supabase
    .from("invoice_items")
    .select("*")
    .order("created_at", { ascending: true });
  if (invoiceId) query = query.eq("invoice_id", invoiceId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as InvoiceItem[];
}

export async function getPayments(): Promise<Payment[]> {
  return rows<Payment>("payments");
}

export async function getExpenseCategories(): Promise<ExpenseCategory[]> {
  return rows<ExpenseCategory>("expense_categories");
}

export async function getExpenses(): Promise<Expense[]> {
  return rows<Expense>("expenses");
}

/** True when a table does not exist yet on the live database
 *  (PostgREST PGRST205 / Postgres 42P01): the Daily page tables
 *  arrive with capri-daily-page.sql, and until it is run the
 *  page must degrade to a clear run-the-SQL message instead of
 *  crashing — the same fallback pattern as the vendor
 *  opening-balance column. */
export function isMissingTable(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message ?? "";
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    message.includes("Could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  );
}

/** Daily entries, or null when the daily_entries table does not
 *  exist yet (capri-daily-page.sql not run): the Daily page then
 *  shows the run-the-SQL message and stays read-only. A real
 *  database failure still throws. */
export async function getDailyEntries(): Promise<DailyEntry[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_entries")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTable(error)) return null;
    throw new Error(error.message);
  }
  return (data ?? []) as unknown as DailyEntry[];
}

/** Daily bank opening rows, or null when the table is missing
 *  (same fallback as getDailyEntries). */
export async function getDailyBank(): Promise<DailyBank[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_bank")
    .select("*")
    .order("date", { ascending: true });
  if (error) {
    if (isMissingTable(error)) return null;
    throw new Error(error.message);
  }
  return (data ?? []) as unknown as DailyBank[];
}

/** The organization's single settings row; defaults when the
 *  setup seed has not been run yet (same fallback as the old
 *  JSON store). */
export async function getSettings(): Promise<Settings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    return {
      business_name: "My Trading Business",
      address: "",
      phone: "",
      invoice_prefix: "INV",
    };
  }
  const s = data as unknown as Settings & { last_invoice_no?: number };
  return {
    business_name: s.business_name,
    address: s.address,
    phone: s.phone,
    invoice_prefix: s.invoice_prefix,
    ...(s.last_invoice_no !== undefined
      ? { last_invoice_no: s.last_invoice_no }
      : {}),
  };
}
