// Product server actions (Brief section 3, module 02).
// Creating a product with opening stock > 0 writes a stock_movements
// row of type "opening" — opening stock is never stored only on the
// product row; movements are the single source of truth for stock.

"use server";

import { revalidatePath } from "next/cache";
import { appendRow, readTable, updateRow } from "@/lib/store";
import { parseAmountInput, parseQtyInput } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import { todayISO } from "@/lib/money";

export type ActionState = { ok: boolean; message: string };

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

export async function addProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  const unit = String(formData.get("unit") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const purchaseRate = parseAmountInput(String(formData.get("purchase_rate") ?? ""));
  const saleRate = parseAmountInput(String(formData.get("sale_rate") ?? ""));
  const openingStock = parseQtyInput(String(formData.get("opening_stock") ?? "0"));
  const lowStockRaw = String(formData.get("low_stock_level") ?? "").trim();
  const lowStock = lowStockRaw === "" ? null : parseQtyInput(lowStockRaw);

  if (!name) return fail("Product name is required.");
  if (!unit) return fail("Unit is required (pcs, kg, bag, carton).");
  if (purchaseRate === null) return fail("Purchase rate must be a valid amount (0 or more).");
  if (saleRate === null) return fail("Sale rate must be a valid amount (0 or more).");
  if (openingStock === null) return fail("Opening stock must be a valid quantity (0 or more).");
  if (lowStockRaw !== "" && lowStock === null) {
    return fail("Low-stock level must be a valid quantity (0 or more).");
  }

  const product = await appendRow("products", {
    name,
    unit,
    purchase_rate: purchaseRate,
    sale_rate: saleRate,
    opening_stock: openingStock,
    code,
    low_stock_level: lowStock,
    is_active: true,
  });

  // Opening stock enters history as an "opening" movement.
  if (openingStock > 0) {
    await appendRow("stock_movements", {
      date: todayISO(),
      product_id: product.id,
      type: "opening",
      qty_in: openingStock,
      qty_out: 0,
      rate: purchaseRate,
      ref_type: null,
      ref_id: null,
      remarks: "Opening stock",
    });
  }

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Product "${name}" saved.`);
}

export async function updateProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const unit = String(formData.get("unit") ?? "").trim();
  const purchaseRate = parseAmountInput(String(formData.get("purchase_rate") ?? ""));
  const saleRate = parseAmountInput(String(formData.get("sale_rate") ?? ""));
  const lowStockRaw = String(formData.get("low_stock_level") ?? "").trim();
  const lowStock = lowStockRaw === "" ? null : parseQtyInput(lowStockRaw);

  if (!id) return fail("Missing product.");
  if (!name) return fail("Product name is required.");
  if (!unit) return fail("Unit is required.");
  if (purchaseRate === null) return fail("Purchase rate must be a valid amount (0 or more).");
  if (saleRate === null) return fail("Sale rate must be a valid amount (0 or more).");
  if (lowStockRaw !== "" && lowStock === null) {
    return fail("Low-stock level must be a valid quantity (0 or more).");
  }

  // Changing a rate never changes old invoices: invoices store the rate
  // used at the time of sale (Brief section 6).
  const updated = await updateRow("products", id, {
    name,
    unit,
    purchase_rate: purchaseRate,
    sale_rate: saleRate,
    low_stock_level: lowStock,
  });
  if (!updated) return fail("Product not found.");

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Product "${name}" updated.`);
}

export async function deactivateProductAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  // Deactivate, never delete: history and old bills still reference it.
  await updateRow("products", id, { is_active: false });
  revalidatePath("/stock");
  revalidatePath("/");
}

export async function reactivateProductAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await updateRow("products", id, { is_active: true });
  revalidatePath("/stock");
  revalidatePath("/");
}
