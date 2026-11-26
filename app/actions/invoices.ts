// Invoice server actions (Brief section 3, module 03; rules in section 6).
// Saving a bill is ALL-OR-NOTHING: everything is validated first, and
// only then are the invoice, its items, the stock "sale" movements and
// the payment (when paid > 0) written. If validation fails, nothing is
// written at all. Each table write is atomic (temp file + rename, see
// lib/store.ts); a crash between table writes can leave at most a
// complete invoice without its later rows, never a half-written table.
// Rates are snapshotted on invoice_items, so later rate changes never
// change old invoices.

"use server";

import { revalidatePath } from "next/cache";
import { newId, readTable, writeSettings, writeTable } from "@/lib/store";
import { formatRs, parseAmountInput, parseQtyInput, todayISO } from "@/lib/money";
import { availableStockMap, nextInvoiceNo, partyBalance } from "@/lib/calc";
import { requireAuth } from "@/lib/auth";
import type { ActionState } from "./products";
import type { Invoice, InvoiceItem, Payment, StockMovement } from "@/lib/types";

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
  const [parties, products, invoices, stockMap] = await Promise.all([
    readTable("parties"),
    readTable("products"),
    readTable("invoices"),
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
    const qty = parseQtyInput(raw.qty);
    const rate = parseAmountInput(raw.rate);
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

  // ---- All validation passed. Compute totals and write, in one step. ----
  const billTotal = items.reduce((sum, it) => sum + Math.round(it.qty * it.rate), 0);
  const previousBalance = await partyBalance(partyId);
  const totalBalance = previousBalance + billTotal;
  const remainingBalance = totalBalance - paid;
  const settings = await readTable("settings");
  const invoiceNo = nextInvoiceNo(settings.invoice_prefix, invoices, settings.last_invoice_no ?? 0);
  const issuedNo = parseInt(invoiceNo.match(/(\d+)\s*$/)?.[1] ?? "0", 10);
  const invoiceId = newId();
  const now = new Date().toISOString();

  const invoice: Invoice = {
    id: invoiceId,
    invoice_no: invoiceNo,
    date,
    party_id: partyId,
    bill_total: billTotal,
    previous_balance: previousBalance,
    paid_amount: paid,
    remaining_balance: remainingBalance,
    created_at: now,
  };
  const invoiceItems: InvoiceItem[] = items.map((it) => {
    const product = products.find((p) => p.id === it.productId)!;
    return {
      id: newId(),
      invoice_id: invoiceId,
      product_id: it.productId,
      qty: it.qty,
      rate: it.rate,
      line_total: Math.round(it.qty * it.rate),
      purchase_rate_at_sale: product.purchase_rate,
      created_at: now,
    };
  });
  const saleMovements: StockMovement[] = items.map((it) => ({
    id: newId(),
    date,
    product_id: it.productId,
    type: "sale",
    qty_in: 0,
    qty_out: it.qty,
    rate: it.rate,
    ref_type: "invoice",
    ref_id: invoiceId,
    remarks: `Sale — Bill ${invoiceNo}`,
    created_at: now,
  }));
  const paymentRows: Payment[] =
    paid > 0
      ? [
          {
            id: newId(),
            date,
            party_id: partyId,
            invoice_id: invoiceId,
            amount: paid,
            remarks: `Payment on Bill ${invoiceNo}`,
            created_at: now,
          },
        ]
      : [];

  const [allItems, allMovements, allPayments] = await Promise.all([
    readTable("invoice_items"),
    readTable("stock_movements"),
    readTable("payments"),
  ]);
  await writeTable("invoices", [...invoices, invoice]);
  await writeTable("invoice_items", [...allItems, ...invoiceItems]);
  await writeTable("stock_movements", [...allMovements, ...saleMovements]);
  if (paymentRows.length > 0) {
    await writeTable("payments", [...allPayments, ...paymentRows]);
  }
  // Remember the highest number ever issued, so this number is never
  // handed out again even if this bill is later deleted.
  await writeSettings({ ...settings, last_invoice_no: issuedNo });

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
 * allowed). It REVERSES the bill instead of leaving traces:
 * - the "sale" stock movements for this invoice are deleted, so the sold
 *   quantity comes back into available stock;
 * - the payment row linked to this invoice is deleted, so the party
 *   balance goes back up;
 * - the invoice and its items are deleted.
 * The invoice NUMBER is never reused: the highest number ever issued is
 * remembered in settings (last_invoice_no), so deleting the latest bill
 * does not free its number.
 */
export async function deleteInvoiceAction(formData: FormData): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, message: "Missing bill." };

  const [invoices, items, movements, payments] = await Promise.all([
    readTable("invoices"),
    readTable("invoice_items"),
    readTable("stock_movements"),
    readTable("payments"),
  ]);
  const invoice = invoices.find((i) => i.id === id);
  if (!invoice) return { ok: false, message: "Bill not found." };

  await writeTable(
    "stock_movements",
    movements.filter((m) => !(m.type === "sale" && m.ref_type === "invoice" && m.ref_id === id)),
  );
  await writeTable(
    "payments",
    payments.filter((p) => p.invoice_id !== id),
  );
  await writeTable(
    "invoice_items",
    items.filter((it) => it.invoice_id !== id),
  );
  await writeTable(
    "invoices",
    invoices.filter((i) => i.id !== id),
  );

  revalidatePath("/sales");
  revalidatePath(`/parties/${invoice.party_id}`);
  revalidatePath("/stock");
  revalidatePath("/");
  return {
    ok: true,
    message: `Bill ${invoice.invoice_no} deleted. Stock was returned and the linked payment was removed.`,
  };
}
