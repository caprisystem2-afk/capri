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
import { ConfirmSubmitButton, SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { btnDangerSm, btnPrimary, btnSecondarySm, inputCls, labelCls } from "@/components/form-styles";
// Colour helpers live in lib/expense-colors.ts (no client directive) —
// the server-rendered Expenses page calls them, and a Server Component
// cannot invoke a function imported from a client module.
import {
  EXPENSE_CATEGORY_COLORS,
  type CategoryWithColor,
} from "@/lib/expense-colors";

/** A row of colour swatches (radio buttons named "color"), like
 *  WhatsApp Business labels: pick a colour for the category, or
 *  "No colour" for none. */
export function ColorPicker({ defaultValue }: { defaultValue?: string | null }) {
  const [selected, setSelected] = useState(defaultValue ?? "");
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold text-black">
      Colour
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Category colour">
        {EXPENSE_CATEGORY_COLORS.map((c) => {
          const active = selected === c.value;
          return (
            <label key={c.value} title={c.name} className="cursor-pointer">
              <input
                type="radio"
                name="color"
                value={c.value}
                checked={active}
                onChange={() => setSelected(c.value)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className="block h-8 w-8 rounded-full border border-gray-300"
                style={{
                  backgroundColor: c.value,
                  outline: active ? "2px solid #023f30" : "none",
                  outlineOffset: "2px",
                }}
              />
              <span className="sr-only">{c.name}</span>
            </label>
          );
        })}
        <label className="cursor-pointer text-xs font-normal text-gray-600 underline">
          <input
            type="radio"
            name="color"
            value=""
            checked={selected === ""}
            onChange={() => setSelected("")}
            className="sr-only"
          />
          No colour
        </label>
      </div>
    </div>
  );
}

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
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Add Expense</SubmitButton>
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
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Save Changes</SubmitButton>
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
      <ConfirmSubmitButton confirmMessage={`Delete this expense of ${amountLabel}? This cannot be undone.`} className={btnDangerSm}>Delete</ConfirmSubmitButton>
    </form>
  );
}

export function AddCategoryForm({ onSuccess }: { onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(addCategoryAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        New Category Name *
        <input name="name" required className={inputCls} placeholder="e.g. Stationery" />
      </label>
      <div className="sm:col-span-2">
        <ColorPicker />
      </div>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Add Category</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

/** Rename form (name + colour fields + Save), shown in a modal. */
export function RenameCategoryForm({
  category,
  onSuccess,
}: {
  category: CategoryWithColor;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateCategoryAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
      <div className="sm:col-span-2">
        <ColorPicker defaultValue={category.color ?? ""} />
      </div>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Rename</SubmitButton>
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
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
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
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Rename
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Rename Category — ${category.name}`}>
        <RenameCategoryForm category={category} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
