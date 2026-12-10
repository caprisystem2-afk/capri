// Invoice server actions (Brief section 3, module 03; rules in section 6).
// Saving a bill is ALL-OR-NOTHING: everything is validated first, and
// only then is the atomic process_bill RPC called. The RPC re-validates
// inside ONE Postgres transaction and writes the invoice, its items,
// the stock "sale" movements and the payment (when paid > 0). If
// validation fails, nothing is written at all; if the RPC fails, the
// transaction rolls everything back — a bill is never half-saved.
// The per-unit purchase value is typed on each bill line and stored
// as purchase_rate_at_sale, so COGS is exact and later changes never
// change old invoices. The vendor (if any) is stored on the invoice.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { formatRs, parseAmountInput, parseQtyInput, todayISO } from "@/lib/money";
import { availableStockMap } from "@/lib/calc";
import {
  getInvoiceItems,
  getInvoices,
  getOrganizationId,
  getParties,
  getProducts,
  getVendors,
} from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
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
  purchase_value?: unknown;
}

interface ParsedBill {
  partyId: string;
  date: string;
  paid: number;
  vendorId: string | null;
  vendorReference: string | null;
  items: { productId: string; qty: number; rate: number; purchaseValue: number }[];
}

/**
 * Parse + validate the bill form (shared by create and edit).
 * `extraStock` adds quantity back into the stock check — used by
 * edit, where the bill's own sold quantity is available again.
 * Returns a fail state instead of the parsed bill when invalid.
 */
async function parseAndValidateBill(
  formData: FormData,
  extraStock?: Map<string, number>,
  // Edit only: the bill's current party/vendor/products may stay
  // even if deactivated since the bill was made.
  allow?: { partyId?: string; vendorId?: string | null; productIds?: Set<string> },
): Promise<ParsedBill | CreateInvoiceState> {
  const partyId = String(formData.get("party_id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const paid = parseAmountInput(String(formData.get("paid_amount") ?? "0"));
  // Vendor (optional): hidden fields from the bill form.
  const vendorIdRaw = String(formData.get("vendor_id") ?? "").trim();
  const vendorId = vendorIdRaw === "" ? null : vendorIdRaw;
  const vendorReferenceRaw = String(formData.get("vendor_reference") ?? "").trim();
  const vendorReference = vendorReferenceRaw === "" ? null : vendorReferenceRaw;

  let rawItems: RawItem[];
  try {
    rawItems = JSON.parse(String(formData.get("items_json") ?? "[]")) as RawItem[];
  } catch {
    return fail("Bill items could not be read. Please try again.");
  }

  // ---- Validation, in order. Nothing is written until all of it passes. ----
  // 1. Party must be selected and must exist (active parties only for new bills).
  if (!partyId) return fail("Select a party before saving the bill.");
  const [parties, products, stockMap, vendors] = await Promise.all([
    getParties(),
    getProducts(),
    availableStockMap(),
    getVendors(),
  ]);
  const party = parties.find(
    (p) => p.id === partyId && (p.is_active || p.id === allow?.partyId),
  );
  if (!party) return fail("Selected party not found or deactivated.");

  // 1b. A linked vendor must exist and be active.
  if (
    vendorId &&
    vendorId !== allow?.vendorId &&
    !vendors.some((v) => v.id === vendorId)
  ) {
    return fail("Selected vendor not found or deactivated.");
  }

  // 2. At least one product row, each with a real product, qty > 0,
  //    rate >= 0 and a per-unit purchase value >= 0 (required on
  //    every line — it is the line's cost).
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return fail("Add at least one product to the bill.");
  }
  const items: { productId: string; qty: number; rate: number; purchaseValue: number }[] = [];
  for (const [i, raw] of rawItems.entries()) {
    const productId = String(raw.product_id ?? "");
    const qty = parseQtyInput(raw.qty as string | number | null | undefined);
    const rate = parseAmountInput(raw.rate as string | number | null | undefined);
    const purchaseValue = parseAmountInput(
      raw.purchase_value as string | number | null | undefined,
    );
    if (!productId) return fail(`Row ${i + 1}: select a product.`);
    const product = products.find(
      (p) => p.id === productId && (p.is_active || allow?.productIds?.has(p.id)),
    );
    if (!product) return fail(`Row ${i + 1}: product not found or deactivated.`);
    if (qty === null || qty <= 0) return fail(`Row ${i + 1}: quantity must be more than 0.`);
    if (rate === null) return fail(`Row ${i + 1}: rate must be a valid amount (0 or more).`);
    if (purchaseValue === null) {
      return fail(`Row ${i + 1}: purchase value must be a valid amount (0 or more).`);
    }
    items.push({ productId, qty, rate, purchaseValue });
  }

  // 3. Stock: never sell more than available (duplicated rows of one
  //    product are totalled before the check). No negative stock, ever.
  const wanted = new Map<string, number>();
  for (const it of items) {
    wanted.set(it.productId, (wanted.get(it.productId) ?? 0) + it.qty);
  }
  for (const [productId, qty] of wanted) {
    const available = (stockMap.get(productId) ?? 0) + (extraStock?.get(productId) ?? 0);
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

  return { partyId, date, paid, vendorId, vendorReference, items };
}

export async function createInvoiceAction(
  _prev: CreateInvoiceState,
  formData: FormData,
): Promise<CreateInvoiceState> {
  await requireAuth();
  const intent = String(formData.get("intent") ?? "save");
  const parsed = await parseAndValidateBill(formData);
  if (!("items" in parsed)) return parsed;
  const { partyId, date, paid, vendorId, vendorReference, items } = parsed;

  // Double-submit guard: the same bill (party + date + total)
  // saved seconds ago is returned instead of saving a second
  // copy and deducting stock twice.
  const orgId = await getOrganizationId();
  if (orgId) {
    const expectedTotal = items.reduce((sum, it) => sum + it.qty * it.rate, 0);
    const dupBill = await findRecentDuplicate(
      "invoices",
      {
        organization_id: orgId,
        party_id: partyId,
        date,
        bill_total: expectedTotal,
      },
      10,
      "invoice_no, remaining_balance",
    );
    if (dupBill) {
      const dupNo = String(dupBill.invoice_no);
      const dupRemaining = Number(dupBill.remaining_balance ?? 0);
      const creditNote =
        dupRemaining < 0 ? ` (Credit ${formatRs(-dupRemaining)})` : "";
      return done(
        `Bill ${dupNo} saved. Total ${formatRs(expectedTotal)}, Remaining ${formatRs(dupRemaining)}${creditNote}.`,
        String(dupBill.id),
        dupNo,
        intent,
      );
    }
  }

  // ---- All validation passed. Save atomically via the RPC. ----
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("process_bill", {
    p_party_id: partyId,
    p_date: date,
    p_items: items.map((it) => ({
      product_id: it.productId,
      qty: it.qty,
      rate: it.rate,
      purchase_value: it.purchaseValue,
    })),
    p_paid: paid,
    p_vendor_id: vendorId,
    p_vendor_reference: vendorReference,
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
 * Edit a bill: same form, same validation, rewritten atomically by
 * the update_bill RPC (capri-edit-delete.sql). The invoice number
 * never changes; stock, the linked payment and both parties'
 * balances follow the edited bill. When the RPC is not on the
 * live database yet, the user is told exactly which SQL to run.
 */
export async function updateInvoiceAction(
  _prev: CreateInvoiceState,
  formData: FormData,
): Promise<CreateInvoiceState> {
  await requireAuth();
  const invoiceId = String(formData.get("invoice_id") ?? "");
  if (!invoiceId) return fail("Missing bill.");

  const invoices = await getInvoices();
  const old = invoices.find((i) => i.id === invoiceId);
  if (!old) return fail("Bill not found.");

  // The bill's own sold quantity is available again for the edit.
  const oldItems = await getInvoiceItems(invoiceId);
  const extraStock = new Map<string, number>();
  for (const it of oldItems) {
    extraStock.set(it.product_id, (extraStock.get(it.product_id) ?? 0) + it.qty);
  }

  const parsed = await parseAndValidateBill(formData, extraStock, {
    partyId: old.party_id,
    vendorId: old.vendor_id,
    productIds: new Set(oldItems.map((it) => it.product_id)),
  });
  if (!("items" in parsed)) return parsed;
  const { partyId, date, paid, vendorId, vendorReference, items } = parsed;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_bill", {
    p_invoice_id: invoiceId,
    p_party_id: partyId,
    p_date: date,
    p_items: items.map((it) => ({
      product_id: it.productId,
      qty: it.qty,
      rate: it.rate,
      purchase_value: it.purchaseValue,
    })),
    p_paid: paid,
    p_vendor_id: vendorId,
    p_vendor_reference: vendorReference,
  });
  if (error || !data) {
    const msg = error?.message ?? "";
    if (
      error?.code === "PGRST202" ||
      msg.includes("Could not find the function") ||
      msg.includes("update_bill")
    ) {
      return fail(
        "Bill editing needs one SQL file first: run capri-edit-delete.sql in Supabase (SQL Editor), then edit again. Nothing was changed.",
      );
    }
    return fail(msg || "Bill could not be updated. Please try again.");
  }
  const result = data as {
    invoice_id: string;
    invoice_no: string;
    bill_total: number;
    previous_balance: number;
    remaining_balance: number;
  };

  revalidatePath("/sales");
  revalidatePath(`/sales/${invoiceId}`);
  revalidatePath(`/parties/${partyId}`);
  if (old.party_id !== partyId) revalidatePath(`/parties/${old.party_id}`);
  revalidatePath("/stock");
  revalidatePath("/vendors");
  if (vendorId) revalidatePath(`/vendors/${vendorId}`);
  if (old.vendor_id && old.vendor_id !== vendorId) {
    revalidatePath(`/vendors/${old.vendor_id}`);
  }
  revalidatePath("/");

  const creditNote =
    result.remaining_balance < 0
      ? ` (Credit ${formatRs(-result.remaining_balance)})`
      : "";
  return done(
    `Bill ${result.invoice_no} updated. Total ${formatRs(result.bill_total)}, Remaining ${formatRs(result.remaining_balance)}${creditNote}.`,
    result.invoice_id,
    result.invoice_no,
    "save",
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
 * - vendor payments against this invoice are deleted too (the bill's
 *   vendor cost goes away with the bill, so nothing is left owed);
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
