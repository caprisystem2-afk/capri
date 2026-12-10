// Stock server actions (Brief section 3, module 02).
// Stock only ever changes through a logged movement row: Stock In,
// opening, sale (Phase 2) or adjustment with a reason. Nobody types
// directly over the available quantity.

"use server";

import { revalidatePath } from "next/cache";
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
