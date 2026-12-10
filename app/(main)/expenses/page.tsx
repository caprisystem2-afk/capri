// Expenses (Brief section 3, module 05): add expenses by category,
// expense history with date-range and category filters, daily expense
// summary grouped by category, and category management (add / rename /
// deactivate / reactivate — never delete, so old expenses keep their
// category). Expenses feed the Dashboard and the Profit & Loss report
// (Phase 4) through the expenses table.

import { getExpenseCategories, getExpenses } from "@/lib/db";
import { SubmitButton } from "@/components/submit-button";
import { formatRs, todayISO } from "@/lib/money";
import {
  deactivateCategoryAction,
  reactivateCategoryAction,
} from "@/app/actions/expenses";
import {
  AddCategoryModal,
  AddExpenseModal,
  DeleteExpenseButton,
  EditExpenseModal,
  RenameCategoryModal,
} from "./forms";
// Colour helpers come from lib, not from ./forms: ./forms is a client
// module and a Server Component cannot call a function imported from
// one — that was the live /expenses crash (digest 152886390).
// Components from ./forms are only rendered, never called.
import {
  categoryChipStyle,
  categoryTintStyle,
  type CategoryWithColor,
} from "@/lib/expense-colors";
import { btnSecondarySm } from "@/components/form-styles";
import {
  cardCls,
  cardLabelCls,
  cardListCls,
  cardRowCls,
  cardTitleCls,
  cardValueCls,
  headRowCls,
  rowCls,
  tableCls,
  tableWrapCls,
  tdNumCls,
  thCls,
  thNumCls,
} from "@/components/table-styles";

export const dynamic = "force-dynamic";

function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-black">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

const filterInputCls =
  "w-full min-w-0 rounded border border-gray-300 px-3 py-2 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30] sm:w-auto";
const filterBtnCls =
  "rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]";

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
  // Categories carry a colour once the backend column exists; until
  // then every colour is undefined and chips render neutral grey.
  const categoriesWithColor = categories as CategoryWithColor[];
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const categoryColor = new Map(categoriesWithColor.map((c) => [c.id, c.color ?? null]));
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
  // When a category is clicked (in the list below), the history
  // shows only that category, tinted in its colour.
  const activeCategory = categoryFilter
    ? categoriesWithColor.find((c) => c.id === categoryFilter)
    : undefined;
  const activeColor = activeCategory?.color ?? null;

  // ---- Daily summary for the selected day (default today). ----
  const day = validDate(params.day, today);
  const dayExpenses = expenses.filter((e) => e.date === day);
  const dayTotal = dayExpenses.reduce((sum, e) => sum + e.amount, 0);
  const byCategory = new Map<string, number>();
  for (const e of dayExpenses) {
    const name = categoryName.get(e.category_id) ?? "Unknown category";
    byCategory.set(name, (byCategory.get(name) ?? 0) + e.amount);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-black">Expenses</h1>
        {activeCategories.length === 0 ? (
          <p className="text-sm text-gray-600">Add a category below first, then add expenses.</p>
        ) : (
          <AddExpenseModal categories={activeCategories} />
        )}
      </div>

      {params.msg && (
        <p className="mt-4 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          {params.msg}
        </p>
      )}

      <Section title="Daily Expense Summary">
        <form method="get" className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          {categoryFilter && <input type="hidden" name="category" value={categoryFilter} />}
          <label className="flex min-w-[9.75rem] flex-1 flex-col gap-1 text-sm font-semibold text-black sm:min-w-0 sm:flex-none">
            Day
            <input type="date" name="day" defaultValue={day} className={filterInputCls} />
          </label>
          <button type="submit" className={filterBtnCls}>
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
          <div className="mt-2 overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Category</th>
                  <th className={thNumCls}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {[...byCategory.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([name, amount]) => (
                    <tr key={name} className={rowCls}>
                      <td className="py-2 pr-3">{name}</td>
                      <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(amount)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Expense History">
        <form method="get" className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="day" value={day} />
          <label className="flex min-w-[9.75rem] flex-1 flex-col gap-1 text-sm font-semibold text-black sm:min-w-0 sm:flex-none">
            From
            <input type="date" name="from" defaultValue={from} className={filterInputCls} />
          </label>
          <label className="flex min-w-[9.75rem] flex-1 flex-col gap-1 text-sm font-semibold text-black sm:min-w-0 sm:flex-none">
            To
            <input type="date" name="to" defaultValue={to} className={filterInputCls} />
          </label>
          <label className="flex min-w-[9.75rem] flex-1 flex-col gap-1 text-sm font-semibold text-black sm:min-w-0 sm:flex-none">
            Category
            <select name="category" defaultValue={categoryFilter} className={filterInputCls}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.is_active ? " (deactivated)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={filterBtnCls}>
            Filter
          </button>
        </form>

        {shown.length === 0 ? (
          <div className="mt-3">
            <p className="text-sm text-gray-600">No expenses match this filter.</p>
            {activeCategory && (
              <p className="mt-2 text-sm">
                <a
                  href={`/expenses?from=${from}&to=${to}&day=${day}`}
                  className="font-semibold text-[#023f30] underline"
                >
                  Clear filter — show all
                </a>
              </p>
            )}
            {activeCategories.length > 0 && (
              <div className="mt-3">
                <AddExpenseModal categories={activeCategories} />
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3">
            {activeCategory && (
              <p className="mb-2 text-sm">
                Showing only{" "}
                <span className="inline-flex items-center gap-1.5 font-semibold text-black">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3.5 w-3.5 rounded-full border border-gray-300"
                    style={categoryChipStyle(activeColor)}
                  />
                  {activeCategory.name}
                </span>{" "}
                expenses.{" "}
                <a
                  href={`/expenses?from=${from}&to=${to}&day=${day}`}
                  className="font-semibold text-[#023f30] underline"
                >
                  Clear filter — show all
                </a>
              </p>
            )}
            {/* Phones: one card per expense. */}
            <div className={cardListCls}>
              {shown.map((e) => (
                <div
                  key={e.id}
                  className={cardCls}
                  style={categoryFilter ? categoryTintStyle(activeColor) : undefined}
                >
                  <p className={cardTitleCls}>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300"
                        style={categoryChipStyle(categoryColor.get(e.category_id))}
                      />
                      {categoryName.get(e.category_id) ?? "—"}
                    </span>
                  </p>
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Date</span>
                    <span className={cardValueCls}>{e.date}</span>
                  </p>
                  {e.description ? (
                    <p className={cardRowCls}>
                      <span className={cardLabelCls}>Description</span>
                      <span className="text-right font-semibold break-words text-black">
                        {e.description}
                      </span>
                    </p>
                  ) : null}
                  <p className={cardRowCls}>
                    <span className={cardLabelCls}>Amount</span>
                    <span className={cardValueCls}>{formatRs(e.amount)}</span>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <EditExpenseModal expense={e} categories={categories} />
                    <DeleteExpenseButton expenseId={e.id} amountLabel={formatRs(e.amount)} />
                  </div>
                </div>
              ))}
              <p className="px-1 text-sm font-bold text-black">Total: {formatRs(historyTotal)}</p>
            </div>
            <div className={tableWrapCls}>
            <table className={tableCls}>
              <thead>
                <tr className={headRowCls}>
                  <th className={thCls}>Date</th>
                  <th className={thCls}>Category</th>
                  <th className={thCls}>Description</th>
                  <th className={thNumCls}>Amount</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr
                    key={e.id}
                    className={rowCls}
                    style={categoryFilter ? categoryTintStyle(activeColor) : undefined}
                  >
                    <td
                      className="py-2 pr-3"
                      style={
                        categoryFilter && activeColor
                          ? { borderLeft: `4px solid ${activeColor}` }
                          : undefined
                      }
                    >
                      {e.date}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300"
                          style={categoryChipStyle(categoryColor.get(e.category_id))}
                        />
                        {categoryName.get(e.category_id) ?? "—"}
                      </span>
                    </td>
                    <td className="py-2 pr-3">{e.description || "—"}</td>
                    <td className={`${tdNumCls} font-semibold text-black`}>{formatRs(e.amount)}</td>
                    <td className="py-2 pr-3">
                      <div className="flex gap-2">
                        <EditExpenseModal expense={e} categories={categories} />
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
                  <td className={tdNumCls}>{formatRs(historyTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
            </div>
          </div>
        )}
      </Section>

      <Section title="Expense Categories" actions={<AddCategoryModal />}>
        {categories.length === 0 ? (
          <div className="mt-3">
            <p className="text-sm text-gray-600">No categories yet.</p>
            <div className="mt-3">
              <AddCategoryModal />
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {categoriesWithColor.map((c) => (
              <div
                key={c.id}
                className={`flex flex-wrap items-center gap-3 rounded border border-[#cfe3d8] p-3 ${!c.is_active ? "opacity-60" : ""}`}
              >
                {/* Clicking a category filters the Expense History to
                    it (and tints the rows in its colour). */}
                <a
                  href={`/expenses?from=${from}&to=${to}&day=${day}&category=${c.id}`}
                  className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-black underline-offset-2 hover:underline"
                  title={`Show only ${c.name} expenses`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 shrink-0 rounded-full border border-gray-300"
                    style={categoryChipStyle(c.color ?? null)}
                  />
                  <span className="min-w-0 truncate">{c.name}</span>
                </a>
                <RenameCategoryModal category={c} />
                {!c.is_active && (
                  <span className="text-xs text-gray-500">Deactivated</span>
                )}
                {c.is_active ? (
                  <form action={deactivateCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <SubmitButton
                      className={btnSecondarySm}
                      pendingLabel="Working…"
                      title="Deactivating hides the category from new expenses. Old expenses keep it."
                    >
                      Deactivate
                    </SubmitButton>
                  </form>
                ) : (
                  <form action={reactivateCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <SubmitButton className={btnSecondarySm} pendingLabel="Working…">
                      Reactivate
                    </SubmitButton>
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
