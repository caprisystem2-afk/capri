// Expense server actions (Brief section 3, module 05).
// Amount must be > 0 and a category is required. Expenses feed the
// Dashboard and (Phase 4) the Profit & Loss report — both read
// expenses from Supabase, so nothing else needs updating here.
// Categories are never deleted when they have expenses: they are
// deactivated instead, so old expenses keep their category name.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getExpenseCategories, getExpenses, getOrganizationId } from "@/lib/db";
import { formatRs, parseAmountInput, todayISO } from "@/lib/money";
import { EXPENSE_CATEGORY_COLORS } from "@/lib/types";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

/**
 * The category colour from the form: "" means no colour (null);
 * anything else must be one of the preset palette values.
 * Returns undefined when the value is not a preset.
 */
function validCategoryColor(raw: string): string | null | undefined {
  const value = raw.trim();
  if (value === "") return null;
  return (EXPENSE_CATEGORY_COLORS as readonly string[]).includes(value)
    ? value
    : undefined;
}

function revalidateExpenses(): void {
  revalidatePath("/expenses");
  revalidatePath("/");
}

export async function addExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const categoryId = String(formData.get("category_id") ?? "");
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const description = String(formData.get("description") ?? "").trim();

  if (!categoryId) return fail("Select a category.");
  const categories = await getExpenseCategories();
  const category = categories.find((c) => c.id === categoryId && c.is_active);
  if (!category) return fail("Category not found or deactivated.");
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupExp = await findRecentDuplicate("expenses", {
    organization_id: orgId,
    category_id: categoryId,
    amount,
    date,
    description,
  });
  if (dupExp) return done(`Expense of ${formatRs(amount)} (${category.name}) saved.`);

  const supabase = await createClient();
  const { error } = await supabase.from("expenses").insert({
    organization_id: orgId,
    date,
    category_id: categoryId,
    amount,
    description,
  });
  if (error) return fail(error.message);

  revalidateExpenses();
  return done(`Expense of ${formatRs(amount)} (${category.name}) saved.`);
}

export async function updateExpenseAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const categoryId = String(formData.get("category_id") ?? "");
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const description = String(formData.get("description") ?? "").trim();

  if (!id) return fail("Missing expense.");
  const expenses = await getExpenses();
  const expense = expenses.find((e) => e.id === id);
  if (!expense) return fail("Expense not found.");
  if (!categoryId) return fail("Select a category.");
  const categories = await getExpenseCategories();
  const category = categories.find((c) => c.id === categoryId);
  // The expense may keep its own category even if it was deactivated
  // since; moving it to another category requires an active one.
  if (!category || (!category.is_active && category.id !== expense.category_id)) {
    return fail("Category not found or deactivated.");
  }
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("expenses")
    .update({ date, category_id: categoryId, amount, description })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Expense not found.");
  revalidateExpenses();
  return done(`Expense updated: ${formatRs(amount)} (${category.name}).`);
}

export async function deleteExpenseAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/expenses");

  const expenses = await getExpenses();
  const expense = expenses.find((e) => e.id === id);
  if (!expense) redirect("/expenses");

  const supabase = await createClient();
  await supabase.from("expenses").delete().eq("id", id);
  redirect(
    `/expenses?msg=${encodeURIComponent(
      `Expense of ${formatRs(expense.amount)} deleted.`,
    )}`,
  );
}

export async function addCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return fail("Category name is required.");
  const color = validCategoryColor(String(formData.get("color") ?? ""));
  if (color === undefined) {
    return fail("Please choose a colour from the list.");
  }

  const categories = await getExpenseCategories();
  if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return fail(`A category named "${name}" already exists.`);
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { error } = await supabase
    .from("expense_categories")
    .insert({ organization_id: orgId, name, color, is_active: true });
  if (error) return fail(error.message);
  revalidateExpenses();
  return done(`Category "${name}" added.`);
}

export async function updateCategoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id) return fail("Missing category.");
  if (!name) return fail("Category name is required.");
  const color = validCategoryColor(String(formData.get("color") ?? ""));
  if (color === undefined) {
    return fail("Please choose a colour from the list.");
  }

  const categories = await getExpenseCategories();
  if (
    categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())
  ) {
    return fail(`A category named "${name}" already exists.`);
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("expense_categories")
    .update({ name, color })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Category not found.");
  revalidateExpenses();
  return done(`Category renamed to "${name}".`);
}

export async function deactivateCategoryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  // Deactivate, never delete: expenses already filed under this
  // category keep their category name.
  const supabase = await createClient();
  await supabase
    .from("expense_categories")
    .update({ is_active: false })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidateExpenses();
}

export async function reactivateCategoryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  const supabase = await createClient();
  await supabase
    .from("expense_categories")
    .update({ is_active: true })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidateExpenses();
}
