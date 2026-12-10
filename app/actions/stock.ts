// Stock server actions (Brief section 3, module 02).
// Stock only ever changes through a logged movement row: Stock In,
// opening, sale (Phase 2) or adjustment with a reason. Nobody types
// directly over the available quantity.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationId, getProducts } from "@/lib/db";
import { parseQtyInput, todayISO } from "@/lib/money";
import { availableStock } from "@/lib/calc";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

export async function stockInAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const productId = String(formData.get("product_id") ?? "");
  const qty = parseQtyInput(String(formData.get("quantity") ?? ""));
  const remarks = String(formData.get("remarks") ?? "").trim();

  if (!productId) return fail("Select a product.");
  const products = await getProducts();
  const product = products.find((p) => p.id === productId && p.is_active);
  if (!product) return fail("Product not found or deactivated.");
  if (qty === null || qty <= 0) return fail("Quantity must be more than 0.");

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupIn = await findRecentDuplicate("stock_movements", {
    organization_id: orgId,
    product_id: productId,
    type: "in",
    qty_in: qty,
    date,
    remarks,
  });
  if (dupIn) return done(`Stock In saved: ${qty} ${product.unit} of "${product.name}".`);

  const supabase = await createClient();
  const { error } = await supabase.from("stock_movements").insert({
    organization_id: orgId,
    date,
    product_id: productId,
    type: "in",
    qty_in: qty,
    qty_out: 0,
    // Products carry no rates any more: new movements carry no rate.
    rate: null,
    ref_type: null,
    ref_id: null,
    remarks,
  });
  if (error) return fail(error.message);

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Stock In saved: ${qty} ${product.unit} of "${product.name}".`);
}

export async function adjustStockAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const productId = String(formData.get("product_id") ?? "");
  const raw = String(formData.get("adjustment") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!productId) return fail("Select a product.");
  const products = await getProducts();
  const product = products.find((p) => p.id === productId && p.is_active);
  if (!product) return fail("Product not found or deactivated.");
  // Adjustment is signed: +10 adds stock, -5 removes stock.
  const adj = raw === "" ? NaN : Number(raw);
  if (!Number.isFinite(adj) || adj === 0) {
    return fail("Adjustment must be a number other than 0 (e.g. 10 or -5).");
  }
  if (!reason) return fail("A reason is required for every adjustment.");

  const current = await availableStock(productId);
  const next = current + adj;
  if (next < 0) {
    return fail(
      `Cannot adjust by ${adj}: available stock is only ${current} ${product.unit}.`,
    );
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupAdj = await findRecentDuplicate("stock_movements", {
    organization_id: orgId,
    product_id: productId,
    type: "adjustment",
    qty_in: adj > 0 ? adj : 0,
    qty_out: adj < 0 ? -adj : 0,
    date,
    remarks: reason,
  });
  if (dupAdj) return done(`Stock adjusted by ${adj} ${product.unit} for "${product.name}".`);

  const supabase = await createClient();
  const { error } = await supabase.from("stock_movements").insert({
    organization_id: orgId,
    date,
    product_id: productId,
    type: "adjustment",
    qty_in: adj > 0 ? adj : 0,
    qty_out: adj < 0 ? -adj : 0,
    // Products carry no rates any more: new movements carry no rate.
    rate: null,
    ref_type: null,
    ref_id: null,
    remarks: reason,
  });
  if (error) return fail(error.message);

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Stock adjusted for "${product.name}": ${adj > 0 ? "+" : ""}${adj} ${product.unit}.`);
}

/**
 * Edit a manual stock entry (opening / Stock In / adjustment).
 * Sale entries belong to bills and are refused here — edit or
 * delete the bill instead, which keeps stock and money together.
 * The edit is refused when it would push available stock below 0.
 */
export async function updateStockMovementAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const remarks = String(formData.get("remarks") ?? "").trim();
  if (!id) return fail("Missing stock entry.");

  const supabase = await createClient();
  const { data: movement } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("id", id)
    .single();
  if (!movement) return fail("Stock entry not found.");
  if (movement.type === "sale") {
    return fail("This is a sale entry from a bill. Edit or delete the bill instead.");
  }

  const products = await getProducts();
  const product = products.find((p) => p.id === movement.product_id);
  if (!product) return fail("Product not found.");

  let qtyIn = 0;
  let qtyOut = 0;
  if (movement.type === "adjustment") {
    const raw = String(formData.get("adjustment") ?? "").trim();
    const adj = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(adj) || adj === 0) {
      return fail("Adjustment must be a number other than 0 (e.g. 10 or -5).");
    }
    if (!remarks) return fail("A reason is required for every adjustment.");
    qtyIn = adj > 0 ? adj : 0;
    qtyOut = adj < 0 ? -adj : 0;
  } else {
    const qty = parseQtyInput(String(formData.get("quantity") ?? ""));
    if (qty === null || qty < 0) {
      return fail("Quantity must be a valid quantity (0 or more).");
    }
    qtyIn = qty;
  }

  const current = await availableStock(movement.product_id);
  const next = current - (movement.qty_in - movement.qty_out) + (qtyIn - qtyOut);
  if (next < 0) {
    return fail(
      `Cannot save: available stock of "${product.name}" would become ${next} ${product.unit}. Reduce the change or add stock first.`,
    );
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const { error } = await supabase
    .from("stock_movements")
    .update({ date, qty_in: qtyIn, qty_out: qtyOut, remarks })
    .eq("id", id)
    .eq("organization_id", orgId);
  if (error) return fail(error.message);

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Stock entry updated for "${product.name}". Available now ${next} ${product.unit}.`);
}

/**
 * Delete a manual stock entry. Refused for sale entries (delete
 * the bill instead) and when removing it would push available
 * stock below 0 (the stock was already sold).
 */
export async function deleteStockMovementAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/stock");

  const supabase = await createClient();
  const { data: movement } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("id", id)
    .single();
  if (!movement) redirect("/stock");
  if (movement.type === "sale") {
    redirect(
      `/stock?msg=${encodeURIComponent("This is a sale entry from a bill. Delete the bill instead — the stock will come back automatically.")}`,
    );
  }

  const products = await getProducts();
  const product = products.find((p) => p.id === movement.product_id);
  const current = await availableStock(movement.product_id);
  const next = current - (movement.qty_in - movement.qty_out);
  if (next < 0) {
    redirect(
      `/stock?msg=${encodeURIComponent(`Cannot delete: stock of "${product?.name ?? "this product"}" would become ${next}. The stock was already sold — delete or edit the bill first, or adjust stock.`)}`,
    );
  }

  const orgId = await getOrganizationId();
  if (!orgId) redirect("/stock");
  await supabase
    .from("stock_movements")
    .delete()
    .eq("id", id)
    .eq("organization_id", orgId);
  redirect(
    `/stock?msg=${encodeURIComponent(`Stock entry deleted for "${product?.name ?? "product"}". Available now ${next} ${product?.unit ?? ""}.`)}`,
  );
}
