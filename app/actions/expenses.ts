// Expense server actions (Brief section 3, module 05).
// Amount must be > 0 and a category is required. Expenses feed the
// Dashboard and (Phase 4) the Profit & Loss report — both read
// expenses.json, so nothing else needs updating here.
// Categories are never deleted when they have expenses: they are
// deactivated instead, so old expenses keep their category name.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { appendRow, readTable, updateRow, writeTable } from "@/lib/store";
import { formatRs, parseAmountInput, todayISO } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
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
  const categories = await readTable("expense_categories");
  const category = categories.find((c) => c.id === categoryId && c.is_active);
  if (!category) return fail("Category not found or deactivated.");
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }

  await appendRow("expenses", {
    date,
    category_id: categoryId,
    amount,
    description,
  });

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
  const expenses = await readTable("expenses");
  const expense = expenses.find((e) => e.id === id);
  if (!expense) return fail("Expense not found.");
  if (!categoryId) return fail("Select a category.");
  const categories = await readTable("expense_categories");
  const category = categories.find((c) => c.id === categoryId);
  // The expense may keep its own category even if it was deactivated
  // since; moving it to another category requires an active one.
  if (!category || (!category.is_active && category.id !== expense.category_id)) {
    return fail("Category not found or deactivated.");
  }
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }

  await updateRow("expenses", id, { date, category_id: categoryId, amount, description });
  revalidateExpenses();
  return done(`Expense updated: ${formatRs(amount)} (${category.name}).`);
}

export async function deleteExpenseAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/expenses");

  const expenses = await readTable("expenses");
  const expense = expenses.find((e) => e.id === id);
  if (!expense) redirect("/expenses");

  await writeTable(
    "expenses",
    expenses.filter((e) => e.id !== id),
  );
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

  const categories = await readTable("expense_categories");
  if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return fail(`A category named "${name}" already exists.`);
  }

  await appendRow("expense_categories", { name, is_active: true });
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

  const categories = await readTable("expense_categories");
  if (
    categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())
  ) {
    return fail(`A category named "${name}" already exists.`);
  }

  const updated = await updateRow("expense_categories", id, { name });
  if (!updated) return fail("Category not found.");
  revalidateExpenses();
  return done(`Category renamed to "${name}".`);
}

export async function deactivateCategoryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  // Deactivate, never delete: expenses already filed under this
  // category keep their category name.
  await updateRow("expense_categories", id, { is_active: false });
  revalidateExpenses();
}

export async function reactivateCategoryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await updateRow("expense_categories", id, { is_active: true });
  revalidateExpenses();
}
