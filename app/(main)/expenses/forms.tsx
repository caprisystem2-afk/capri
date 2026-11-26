// Expense forms (client components). Money is typed in rupees; the
// actions convert to paisa. Categories are managed on the same page:
// add, rename, deactivate / reactivate — never deleted, so expenses
// already filed under a category keep their category name.
// Shown inside a Modal — see the *Modal launchers at the bottom.

"use client";

import { useActionState, useEffect, useState } from "react";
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
import { Modal } from "@/components/modal";
import { btnDangerSm, btnPrimary, inputCls, labelCls } from "@/components/form-styles";

const initialState: ActionState = { ok: false, message: "" };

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

export function AddExpenseForm({
  categories,
  onSuccess,
}: {
  categories: ExpenseCategory[];
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(addExpenseAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Add Expense"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditExpenseForm({
  expense,
  categories,
  onSuccess,
}: {
  expense: Expense;
  categories: ExpenseCategory[];
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateExpenseAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save Changes"}
        </button>
      </div>
      <div className="sm:col-span-2">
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
        className={btnDangerSm}
      >
        Delete
      </button>
    </form>
  );
}

export function AddCategoryForm({ onSuccess }: { onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(addCategoryAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        New Category Name *
        <input name="name" required className={inputCls} placeholder="e.g. Stationery" />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Add Category"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

/** Rename form (name field + Save), shown in a modal. */
export function RenameCategoryForm({
  category,
  onSuccess,
}: {
  category: ExpenseCategory;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateCategoryAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={category.id} />
      <label className={labelCls}>
        Category Name *
        <input
          name="name"
          required
          defaultValue={category.name}
          className={inputCls}
          aria-label="Category name"
        />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Rename"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AddExpenseModal({ categories }: { categories: ExpenseCategory[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Add Expense
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Expense">
        <AddExpenseForm categories={categories} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function EditExpenseModal({
  expense,
  categories,
}: {
  expense: Expense;
  categories: ExpenseCategory[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534]"
      >
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit Expense">
        <EditExpenseForm expense={expense} categories={categories} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function AddCategoryModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Add Category
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Category">
        <AddCategoryForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function RenameCategoryModal({ category }: { category: ExpenseCategory }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534]"
      >
        Rename
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Rename Category — ${category.name}`}>
        <RenameCategoryForm category={category} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
