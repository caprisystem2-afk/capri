// Expense forms (client components). Money is typed in rupees; the
// actions convert to paisa. Categories are managed on the same page:
// add, rename, deactivate / reactivate — never deleted, so expenses
// already filed under a category keep their category name.

"use client";

import { useActionState } from "react";
import {
  addCategoryAction,
  addExpenseAction,
  deleteExpenseAction,
  updateCategoryAction,
  updateExpenseAction,
} from "@/app/actions/expenses";
import type { ActionState } from "@/app/actions/products";
import { todayISO } from "@/lib/money";
import type { Expense, ExpenseCategory } from "@/lib/types";

const initialState: ActionState = { ok: false, message: "" };

const inputCls = "rounded border border-gray-300 px-3 py-2 text-sm text-black";
const labelCls = "flex flex-col gap-1 text-sm font-semibold text-black";
const btnCls =
  "rounded bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532d] disabled:opacity-60";

function Message({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`mt-3 rounded border px-3 py-2 text-sm ${
        state.ok
          ? "border-green-300 bg-green-50 text-green-900"
          : "border-red-300 bg-red-50 text-red-800"
      }`}
    >
      {state.message}
    </p>
  );
}

function CategorySelect({
  categories,
  defaultValue,
}: {
  categories: ExpenseCategory[];
  defaultValue?: string;
}) {
  return (
    <select name="category_id" required defaultValue={defaultValue ?? ""} className={inputCls}>
      <option value="" disabled>
        Select category
      </option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
          {!c.is_active ? " (deactivated)" : ""}
        </option>
      ))}
    </select>
  );
}

export function AddExpenseForm({ categories }: { categories: ExpenseCategory[] }) {
  const [state, formAction, pending] = useActionState(addExpenseAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Category *
        <CategorySelect categories={categories} />
      </label>
      <label className={labelCls}>
        Amount (Rs.) *
        <input name="amount" type="number" min="0" step="0.01" required className={inputCls} />
      </label>
      <label className={labelCls}>
        Description
        <input name="description" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Add Expense"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditExpenseForm({
  expense,
  categories,
}: {
  expense: Expense;
  categories: ExpenseCategory[];
}) {
  const [state, formAction, pending] = useActionState(updateExpenseAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="id" value={expense.id} />
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={expense.date} className={inputCls} />
      </label>
      <label className={labelCls}>
        Category *
        <CategorySelect categories={categories} defaultValue={expense.category_id} />
      </label>
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={expense.amount / 100}
          className={inputCls}
        />
      </label>
      <label className={labelCls}>
        Description
        <input name="description" defaultValue={expense.description} className={inputCls} />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Save Changes"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Message state={state} />
      </div>
    </form>
  );
}

export function DeleteExpenseButton({ expenseId, amountLabel }: { expenseId: string; amountLabel: string }) {
  return (
    <form action={deleteExpenseAction}>
      <input type="hidden" name="id" value={expenseId} />
      <button
        type="submit"
        onClick={(e) => {
          if (
            !window.confirm(
              `Delete this expense of ${amountLabel}? This cannot be undone.`,
            )
          ) {
            e.preventDefault();
          }
        }}
        className="rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700 hover:bg-red-50"
      >
        Delete
      </button>
    </form>
  );
}

export function AddCategoryForm() {
  const [state, formAction, pending] = useActionState(addCategoryAction, initialState);
  return (
    <form action={formAction} className="mt-3 flex flex-wrap items-end gap-3">
      <label className={labelCls}>
        New Category Name *
        <input name="name" required className={inputCls} placeholder="e.g. Stationery" />
      </label>
      <button type="submit" disabled={pending} className={btnCls}>
        {pending ? "Saving…" : "Add Category"}
      </button>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}

/** One row's rename form (inline name field + Save). */
export function RenameCategoryForm({ category }: { category: ExpenseCategory }) {
  const [state, formAction, pending] = useActionState(updateCategoryAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={category.id} />
      <input
        name="name"
        required
        defaultValue={category.name}
        className={`${inputCls} w-40 py-1`}
        aria-label="Category name"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
      >
        Rename
      </button>
      {state.message && (
        <span className={`text-xs ${state.ok ? "text-green-800" : "text-red-700"}`}>{state.message}</span>
      )}
    </form>
  );
}
