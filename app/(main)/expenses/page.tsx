// Expenses (Brief section 3, module 05): add expenses by category,
// expense history with date-range and category filters, daily expense
// summary grouped by category, and category management (add / rename /
// deactivate / reactivate — never delete, so old expenses keep their
// category). Expenses feed the Dashboard and the Profit & Loss report
// (Phase 4) through the expenses table.

import Link from "next/link";
import { getExpenseCategories, getExpenses } from "@/lib/db";
import { formatRs, todayISO } from "@/lib/money";
import {
  deactivateCategoryAction,
  reactivateCategoryAction,
} from "@/app/actions/expenses";
import {
  AddCategoryForm,
  AddExpenseForm,
  DeleteExpenseButton,
  EditExpenseForm,
  RenameCategoryForm,
} from "./forms";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 rounded border border-gray-300 bg-white p-5">
      <h2 className="text-lg font-bold text-black">{title}</h2>
      {children}
    </section>
  );
}

function validDate(raw: string | undefined, fallback: string): string {
  return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : fallback;
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    category?: string;
    day?: string;
    edit?: string;
    msg?: string;
  }>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [categories, expenses] = await Promise.all([
    getExpenseCategories(),
    getExpenses(),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const activeCategories = categories.filter((c) => c.is_active);

  // ---- History filters (default: this month so far). ----
  const from = validDate(params.from, monthStart);
  const to = validDate(params.to, today);
  const categoryFilter = params.category ?? "";
  const shown = expenses
    .filter(
      (e) =>
        e.date >= from &&
        e.date <= to &&
        (categoryFilter === "" || e.category_id === categoryFilter),
    )
    .sort((a, b) =>
      a.date === b.date ? b.created_at.localeCompare(a.created_at) : b.date.localeCompare(a.date),
    );
  const historyTotal = shown.reduce((sum, e) => sum + e.amount, 0);

  // ---- Daily summary for the selected day (default today). ----
  const day = validDate(params.day, today);
  const dayExpenses = expenses.filter((e) => e.date === day);
  const dayTotal = dayExpenses.reduce((sum, e) => sum + e.amount, 0);
  const byCategory = new Map<string, number>();
  for (const e of dayExpenses) {
    const name = categoryName.get(e.category_id) ?? "Unknown category";
    byCategory.set(name, (byCategory.get(name) ?? 0) + e.amount);
  }

  const editing = params.edit
    ? expenses.find((e) => e.id === params.edit)
    : undefined;

  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Expenses</h1>

      {params.msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {params.msg}
        </p>
      )}

      <Section title="Add Expense">
        {activeCategories.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No active categories yet. Add a category below first.
          </p>
        ) : (
          <AddExpenseForm categories={activeCategories} />
        )}
      </Section>

      {editing && (
        <Section title="Edit Expense">
          <EditExpenseForm expense={editing} categories={categories} />
          <p className="mt-3 text-sm">
            <Link href="/expenses" className="text-[#166534] underline">
              Cancel editing
            </Link>
          </p>
        </Section>
      )}

      <Section title="Daily Expense Summary">
        <form method="get" className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          {categoryFilter && <input type="hidden" name="category" value={categoryFilter} />}
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            Day
            <input
              type="date"
              name="day"
              defaultValue={day}
              className="rounded border border-gray-300 px-3 py-2 text-sm text-black"
            />
          </label>
          <button
            type="submit"
            className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100"
          >
            Show
          </button>
        </form>
        <p className="mt-3 text-sm">
          Total for <span className="font-semibold text-black">{day}</span>:{" "}
          <span className="text-lg font-bold text-black">{formatRs(dayTotal)}</span>
        </p>
        {dayExpenses.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600">No expenses on this day.</p>
        ) : (
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-300 text-left">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Amount</th>
              </tr>
            </thead>
            <tbody>
              {[...byCategory.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([name, amount]) => (
                  <tr key={name} className="border-b border-gray-200">
                    <td className="py-2 pr-3">{name}</td>
                    <td className="py-2 pr-3 font-semibold text-black">{formatRs(amount)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="Expense History">
        <form method="get" className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="day" value={day} />
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            From
            <input
              type="date"
              name="from"
              defaultValue={from}
              className="rounded border border-gray-300 px-3 py-2 text-sm text-black"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            To
            <input
              type="date"
              name="to"
              defaultValue={to}
              className="rounded border border-gray-300 px-3 py-2 text-sm text-black"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            Category
            <select
              name="category"
              defaultValue={categoryFilter}
              className="rounded border border-gray-300 px-3 py-2 text-sm text-black"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.is_active ? " (deactivated)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100"
          >
            Filter
          </button>
        </form>

        {shown.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No expenses match this filter.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id} className="border-b border-gray-200">
                    <td className="py-2 pr-3">{e.date}</td>
                    <td className="py-2 pr-3">{categoryName.get(e.category_id) ?? "—"}</td>
                    <td className="py-2 pr-3">{e.description || "—"}</td>
                    <td className="py-2 pr-3 font-semibold text-black">{formatRs(e.amount)}</td>
                    <td className="py-2 pr-3">
                      <div className="flex gap-2">
                        <Link
                          href={`/expenses?from=${from}&to=${to}&category=${categoryFilter}&day=${day}&edit=${e.id}`}
                          className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
                        >
                          Edit
                        </Link>
                        <DeleteExpenseButton expenseId={e.id} amountLabel={formatRs(e.amount)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold text-black">
                  <td colSpan={3} className="py-2 pr-3">
                    Total
                  </td>
                  <td className="py-2 pr-3">{formatRs(historyTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Section>

      <Section title="Expense Categories">
        <AddCategoryForm />
        {categories.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">No categories yet.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {categories.map((c) => (
              <div
                key={c.id}
                className={`flex flex-wrap items-center gap-3 rounded border border-gray-200 p-3 ${!c.is_active ? "opacity-60" : ""}`}
              >
                <RenameCategoryForm category={c} />
                {!c.is_active && (
                  <span className="text-xs text-gray-500">Deactivated</span>
                )}
                {c.is_active ? (
                  <form action={deactivateCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <button
                      type="submit"
                      className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
                      title="Deactivating hides the category from new expenses. Old expenses keep it."
                    >
                      Deactivate
                    </button>
                  </form>
                ) : (
                  <form action={reactivateCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <button
                      type="submit"
                      className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100"
                    >
                      Reactivate
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">
          Categories are never deleted — deactivating one hides it from new expenses, and expenses
          already filed under it keep their category.
        </p>
      </Section>
    </div>
  );
}
