// Invoice server actions (Brief section 3, module 03; rules in section 6).
// Saving a bill is ALL-OR-NOTHING: everything is validated first, and
// only then is the atomic process_bill RPC called. The RPC re-validates
// inside ONE Postgres transaction and writes the invoice, its items,
// the stock "sale" movements and the payment (when paid > 0). If
// validation fails, nothing is written at all; if the RPC fails, the
// transaction rolls everything back — a bill is never half-saved.
// Rates are snapshotted on invoice_items, so later rate changes never
// change old invoices.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { formatRs, parseAmountInput, parseQtyInput, todayISO } from "@/lib/money";
import { availableStockMap } from "@/lib/calc";
import { getParties, getProducts } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import type { ActionState } from "./products";

export type CreateInvoiceState = ActionState & {
  /** Set on success so the form can go to the saved bill / print view. */
  invoiceId?: string | null;
  invoiceNo?: string;
  intent?: string;
};

const fail = (message: string): CreateInvoiceState => ({ ok: false, message });
const done = (message: string, invoiceId: string, invoiceNo: string, intent: string): CreateInvoiceState => ({
  ok: true,
  message,
  invoiceId,
  invoiceNo,
  intent,
});

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

interface RawItem {
  product_id?: unknown;
  qty?: unknown;
  rate?: unknown;
}

export async function createInvoiceAction(
  _prev: CreateInvoiceState,
  formData: FormData,
): Promise<CreateInvoiceState> {
  await requireAuth();
  const intent = String(formData.get("intent") ?? "save");
  const partyId = String(formData.get("party_id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const paid = parseAmountInput(String(formData.get("paid_amount") ?? "0"));

  let rawItems: RawItem[];
  try {
    rawItems = JSON.parse(String(formData.get("items_json") ?? "[]")) as RawItem[];
  } catch {
    return fail("Bill items could not be read. Please try again.");
  }

  // ---- Validation, in order. Nothing is written until all of it passes. ----
  // 1. Party must be selected and must exist (active parties only for new bills).
  if (!partyId) return fail("Select a party before saving the bill.");
  const [parties, products, stockMap] = await Promise.all([
    getParties(),
    getProducts(),
    availableStockMap(),
  ]);
  const party = parties.find((p) => p.id === partyId && p.is_active);
  if (!party) return fail("Selected party not found or deactivated.");

  // 2. At least one product row, each with a real product, qty > 0, rate >= 0.
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return fail("Add at least one product to the bill.");
  }
  const items: { productId: string; qty: number; rate: number }[] = [];
  for (const [i, raw] of rawItems.entries()) {
    const productId = String(raw.product_id ?? "");
    const qty = parseQtyInput(raw.qty as string | number | null | undefined);
    const rate = parseAmountInput(raw.rate as string | number | null | undefined);
    if (!productId) return fail(`Row ${i + 1}: select a product.`);
    const product = products.find((p) => p.id === productId && p.is_active);
    if (!product) return fail(`Row ${i + 1}: product not found or deactivated.`);
    if (qty === null || qty <= 0) return fail(`Row ${i + 1}: quantity must be more than 0.`);
    if (rate === null) return fail(`Row ${i + 1}: rate must be a valid amount (0 or more).`);
    items.push({ productId, qty, rate });
  }

  // 3. Stock: never sell more than available (duplicated rows of one
  //    product are totalled before the check). No negative stock, ever.
  const wanted = new Map<string, number>();
  for (const it of items) {
    wanted.set(it.productId, (wanted.get(it.productId) ?? 0) + it.qty);
  }
  for (const [productId, qty] of wanted) {
    const available = stockMap.get(productId) ?? 0;
    if (qty > available) {
      const product = products.find((p) => p.id === productId);
      return fail(
        `Only ${available} ${product?.unit ?? ""} of "${product?.name ?? "product"}" available — cannot sell ${qty}.`,
      );
    }
  }

  // 4. Paid amount must be a valid amount, 0 or more. More than the total
  //    is allowed as an advance: the balance goes negative (credit).
  if (paid === null) return fail("Paid amount must be a valid amount (0 or more).");

  // ---- All validation passed. Save atomically via the RPC. ----
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("process_bill", {
    p_party_id: partyId,
    p_date: date,
    p_items: items.map((it) => ({ product_id: it.productId, qty: it.qty, rate: it.rate })),
    p_paid: paid,
  });
  if (error || !data) {
    return fail(error?.message ?? "Bill could not be saved. Please try again.");
  }
  const result = data as {
    invoice_id: string;
    invoice_no: string;
    bill_total: number;
    previous_balance: number;
    remaining_balance: number;
  };
  const invoiceId = result.invoice_id;
  const invoiceNo = result.invoice_no;
  const billTotal = result.bill_total;
  const remainingBalance = result.remaining_balance;

  revalidatePath("/sales");
  revalidatePath(`/sales/${invoiceId}`);
  revalidatePath(`/parties/${partyId}`);
  revalidatePath("/stock");
  revalidatePath("/");

  const creditNote =
    remainingBalance < 0 ? ` (Credit ${formatRs(-remainingBalance)})` : "";
  return done(
    `Bill ${invoiceNo} saved. Total ${formatRs(billTotal)}, Remaining ${formatRs(remainingBalance)}${creditNote}.`,
    invoiceId,
    invoiceNo,
    intent,
  );
}

/**
 * Admin-only bill delete (the single admin is the only user, so this is
 * allowed). It REVERSES the bill instead of leaving traces, via the
 * atomic reverse_bill RPC:
 * - the "sale" stock movements for this invoice are deleted, so the sold
 *   quantity comes back into available stock;
 * - the payment row linked to this invoice is deleted, so the party
 *   balance goes back up;
 * - the invoice and its items are deleted.
 * The invoice NUMBER is never reused: the highest number ever issued is
 * remembered in settings (last_invoice_no), so deleting the latest bill
 * does not free its number.
 */
export async function deleteInvoiceAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/sales");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reverse_bill", { p_invoice_id: id });
  if (error || !data) redirect("/sales");
  const invoiceNo = data as string;

  redirect(
    `/sales?msg=${encodeURIComponent(
      `Bill ${invoiceNo} deleted. Stock was returned and the linked payment was removed.`,
    )}`,
  );
}
