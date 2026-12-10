// Product server actions (Brief section 3, module 02).
// Creating a product with opening stock > 0 writes a stock_movements
// row of type "opening" — opening stock is never stored only on the
// product row; movements are the single source of truth for stock.

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationId } from "@/lib/db";
import { parseQtyInput } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import { todayISO } from "@/lib/money";

export type ActionState = { ok: boolean; message: string };

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

export async function addProductAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  const unit = String(formData.get("unit") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const openingStock = parseQtyInput(String(formData.get("opening_stock") ?? "0"));
  const lowStockRaw = String(formData.get("low_stock_level") ?? "").trim();
  const lowStock = lowStockRaw === "" ? null : parseQtyInput(lowStockRaw);

  if (!name) return fail("Product name is required.");
  if (!unit) return fail("Unit is required (pcs, kg, bag, carton).");
  if (openingStock === null) return fail("Opening stock must be a valid quantity (0 or more).");
  if (lowStockRaw !== "" && lowStock === null) {
    return fail("Low-stock level must be a valid quantity (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupProduct = await findRecentDuplicate("products", {
    organization_id: orgId,
    name,
    unit,
    opening_stock: openingStock,
  });
  if (dupProduct) return done(`Product "${name}" saved.`);

  const supabase = await createClient();
  const { data: product, error } = await supabase
    .from("products")
    .insert({
      organization_id: orgId,
      name,
      unit,
      opening_stock: openingStock,
      code,
      low_stock_level: lowStock,
      is_active: true,
    })
    .select()
    .single();
  if (error || !product) return fail(error?.message ?? "Product could not be saved.");

  // Opening stock enters history as an "opening" movement. Products
  // carry no rates any more, so the movement rate is null.
  if (openingStock > 0) {
    const { error: movementError } = await supabase.from("stock_movements").insert({
      organization_id: orgId,
      date: todayISO(),
      product_id: product.id,
      type: "opening",
      qty_in: openingStock,
      qty_out: 0,
      rate: null,
      ref_type: null,
      ref_id: null,
      remarks: "Opening stock",
    });
    if (movementError) return fail(movementError.message);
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
  const lowStockRaw = String(formData.get("low_stock_level") ?? "").trim();
  const lowStock = lowStockRaw === "" ? null : parseQtyInput(lowStockRaw);

  if (!id) return fail("Missing product.");
  if (!name) return fail("Product name is required.");
  if (!unit) return fail("Unit is required.");
  if (lowStockRaw !== "" && lowStock === null) {
    return fail("Low-stock level must be a valid quantity (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  // Products carry no rates any more, so there is nothing rate-like
  // to update. Changing a product never changes old invoices:
  // invoices store the purchase value used at the time of sale
  // (Brief section 6).
  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("products")
    .update({
      name,
      unit,
      low_stock_level: lowStock,
    })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Product not found.");

  revalidatePath("/stock");
  revalidatePath("/");
  return done(`Product "${name}" updated.`);
}

export async function deactivateProductAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  // Deactivate, never delete: history and old bills still reference it.
  const supabase = await createClient();
  await supabase
    .from("products")
    .update({ is_active: false })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidatePath("/stock");
  revalidatePath("/");
}

export async function reactivateProductAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  const supabase = await createClient();
  await supabase
    .from("products")
    .update({ is_active: true })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidatePath("/stock");
  revalidatePath("/");
}
