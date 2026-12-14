// Daily Stock page actions (temporary fixed register, client
// order 2026-12-14). Stock In/Out here write ordinary
// stock_movements rows marked ref_type "daily_stock", so the
// register, the Stock page and available stock always agree and
// NO new SQL is needed for the register. Only the free detail
// lines ("Aaj Factory Mein Kya Aaya") use their own table
// (capri-daily-stock.sql); until it is run those actions return
// a clear run-the-SQL message and nothing else breaks.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationId, getProducts, isMissingTable } from "@/lib/db";
import { parseQtyInput, todayISO } from "@/lib/money";
import { availableStock } from "@/lib/calc";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";
const DETAIL_SQL_MSG =
  "Detail wala hissa chalane ke liye ek dafa Supabase mein capri-daily-stock.sql run karo. Register baghair is ke bhi chalta rahega.";

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

function refreshStockPages() {
  revalidatePath("/daily-stock");
  revalidatePath("/stock");
  revalidatePath("/");
}

/** Stock In or Stock Out from the register modal. Out is an
 *  adjustment movement (qty_out) and may not take available
 *  stock below zero. */
export async function addDailyStockEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const direction = String(formData.get("direction") ?? "in");
  const productId = String(formData.get("product_id") ?? "");
  const qty = parseQtyInput(String(formData.get("quantity") ?? ""));
  const remarks = String(formData.get("remarks") ?? "").trim();

  if (!productId) return fail("Item select karo.");
  const products = await getProducts();
  const product = products.find((p) => p.id === productId && p.is_active);
  if (!product) return fail("Item nahi mila ya band hai.");
  if (qty === null || qty <= 0) return fail("Quantity 0 se zyada likho.");

  const isOut = direction === "out";
  if (isOut) {
    const current = await availableStock(productId);
    if (qty > current) {
      return fail(
        `Stock Out nahi ho sakta: "${product.name}" ka stock sirf ${current} ${product.unit} hai.`,
      );
    }
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const type = isOut ? "adjustment" : "in";
  const dup = await findRecentDuplicate("stock_movements", {
    organization_id: orgId,
    product_id: productId,
    type,
    qty_in: isOut ? 0 : qty,
    qty_out: isOut ? qty : 0,
    date,
    remarks,
    ref_type: "daily_stock",
  });
  const label = isOut ? "Stock Out" : "Stock In";
  if (dup) return done(`${label} save ho gaya: ${qty} ${product.unit} "${product.name}".`);

  const supabase = await createClient();
  const { error } = await supabase.from("stock_movements").insert({
    organization_id: orgId,
    date,
    product_id: productId,
    type,
    qty_in: isOut ? 0 : qty,
    qty_out: isOut ? qty : 0,
    rate: null,
    ref_type: "daily_stock",
    ref_id: null,
    remarks,
  });
  if (error) return fail(error.message);

  refreshStockPages();
  return done(`${label} save ho gaya: ${qty} ${product.unit} "${product.name}".`);
}

/** Edit an entry typed on this page (qty, date, note). Refused
 *  when the change would push available stock below zero. */
export async function updateDailyStockEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const qty = parseQtyInput(String(formData.get("quantity") ?? ""));
  const remarks = String(formData.get("remarks") ?? "").trim();
  if (!id) return fail("Entry nahi mili.");
  if (qty === null || qty <= 0) return fail("Quantity 0 se zyada likho.");

  const supabase = await createClient();
  const { data: movement } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("id", id)
    .single();
  if (!movement || movement.ref_type !== "daily_stock") {
    return fail("Ye entry is page ki nahi hai, yahan edit nahi hogi.");
  }

  const products = await getProducts();
  const product = products.find((p) => p.id === movement.product_id);
  if (!product) return fail("Item nahi mila.");

  const isOut = movement.qty_out > 0;
  const qtyIn = isOut ? 0 : qty;
  const qtyOut = isOut ? qty : 0;
  const current = await availableStock(movement.product_id);
  const next = current - (movement.qty_in - movement.qty_out) + (qtyIn - qtyOut);
  if (next < 0) {
    return fail(
      `Save nahi ho sakta: "${product.name}" ka stock ${next} ${product.unit} ho jayega. Pehle stock add karo.`,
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

  refreshStockPages();
  return done(`Entry update ho gayi: "${product.name}" ab ${next} ${product.unit}.`);
}

/** Delete an entry typed on this page; its stock effect
 *  reverses with the row. Refused when removal would push
 *  available stock below zero (the stock was already sold). */
export async function deleteDailyStockEntryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const back = `/daily-stock?date=${date}`;
  if (!id) redirect(back);

  const supabase = await createClient();
  const { data: movement } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("id", id)
    .single();
  if (!movement || movement.ref_type !== "daily_stock") redirect(back);

  const products = await getProducts();
  const product = products.find((p) => p.id === movement.product_id);
  const current = await availableStock(movement.product_id);
  const next = current - (movement.qty_in - movement.qty_out);
  if (next < 0) {
    redirect(
      `${back}&msg=${encodeURIComponent(`Delete nahi ho sakta: "${product?.name ?? "item"}" ka stock ${next} ho jayega, stock pehle hi bik chuka hai.`)}`,
    );
  }

  const orgId = await getOrganizationId();
  if (!orgId) redirect(back);
  await supabase
    .from("stock_movements")
    .delete()
    .eq("id", id)
    .eq("organization_id", orgId);
  refreshStockPages();
  redirect(
    `${back}&msg=${encodeURIComponent(`Entry delete ho gayi: "${product?.name ?? "item"}" ab ${next} ${product?.unit ?? ""}.`)}`,
  );
}

/** Naya item seedha register se: product + opening movement on
 *  the selected date, so it appears in that day's register. */
export async function addDailyStockItemAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const name = String(formData.get("name") ?? "").trim();
  const unit = String(formData.get("unit") ?? "").trim() || "pcs";
  const opening = parseQtyInput(String(formData.get("opening_stock") ?? "0"));
  if (!name) return fail("Item ka naam likho.");
  if (opening === null) return fail("Opening balance sahi quantity mein likho (0 ya zyada).");

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dup = await findRecentDuplicate("products", {
    organization_id: orgId,
    name,
    unit,
    opening_stock: opening,
  });
  if (dup) return done(`Item "${name}" save ho gaya.`);

  const supabase = await createClient();
  const { data: product, error } = await supabase
    .from("products")
    .insert({
      organization_id: orgId,
      name,
      unit,
      opening_stock: opening,
      code: "",
      low_stock_level: null,
      is_active: true,
    })
    .select()
    .single();
  if (error || !product) return fail(error?.message ?? "Item save nahi hua.");

  if (opening > 0) {
    const { error: movementError } = await supabase.from("stock_movements").insert({
      organization_id: orgId,
      date,
      product_id: product.id,
      type: "opening",
      qty_in: opening,
      qty_out: 0,
      rate: null,
      ref_type: "daily_stock",
      ref_id: null,
      remarks: "Opening balance",
    });
    if (movementError) return fail(movementError.message);
  }

  refreshStockPages();
  return done(`Item "${name}" register mein aa gaya.`);
}

// ---- Detail lines ("Aaj Factory Mein Kya Aaya") ----

function detailFields(formData: FormData) {
  return {
    date: validDate(String(formData.get("date") ?? "").trim()),
    item_name: String(formData.get("item_name") ?? "").trim(),
    qty_text: String(formData.get("qty_text") ?? "").trim(),
    note: String(formData.get("note") ?? "").trim(),
  };
}

export async function addDailyStockDetailAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const fields = detailFields(formData);
  if (!fields.item_name) return fail("Cheez ka naam likho, e.g. Wrapper, Dabba, Cheeni.");

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dup = await findRecentDuplicate("daily_stock_details", {
    organization_id: orgId,
    date: fields.date,
    item_name: fields.item_name,
    qty_text: fields.qty_text,
    note: fields.note,
  });
  if (dup) return done(`Detail save ho gayi: "${fields.item_name}".`);

  const supabase = await createClient();
  const { error } = await supabase
    .from("daily_stock_details")
    .insert({ organization_id: orgId, ...fields });
  if (error) return fail(isMissingTable(error) ? DETAIL_SQL_MSG : error.message);

  revalidatePath("/daily-stock");
  return done(`Detail save ho gayi: "${fields.item_name}".`);
}

export async function updateDailyStockDetailAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const fields = detailFields(formData);
  if (!id) return fail("Detail nahi mili.");
  if (!fields.item_name) return fail("Cheez ka naam likho.");

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { error } = await supabase
    .from("daily_stock_details")
    .update(fields)
    .eq("id", id)
    .eq("organization_id", orgId);
  if (error) return fail(isMissingTable(error) ? DETAIL_SQL_MSG : error.message);

  revalidatePath("/daily-stock");
  return done(`Detail update ho gayi: "${fields.item_name}".`);
}

export async function deleteDailyStockDetailAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const back = `/daily-stock?date=${date}`;
  if (!id) redirect(back);

  const orgId = await getOrganizationId();
  if (!orgId) redirect(back);
  const supabase = await createClient();
  const { error } = await supabase
    .from("daily_stock_details")
    .delete()
    .eq("id", id)
    .eq("organization_id", orgId);
  if (error) {
    redirect(`${back}&msg=${encodeURIComponent(isMissingTable(error) ? DETAIL_SQL_MSG : error.message)}`);
  }
  revalidatePath("/daily-stock");
  redirect(`${back}&msg=${encodeURIComponent("Detail delete ho gayi.")}`);
}
