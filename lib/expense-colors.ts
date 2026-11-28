// Expense-category colours — shared by the server-rendered Expenses
// page and the client modals. This module has no client directive:
// the page calls categoryChipStyle()/categoryTintStyle() during its
// server render, and a Server Component cannot invoke a function
// imported from a client module (Next.js throws "Attempted to call
// ... from the server but ... is on the client").
// The palette here is the same set the server action validates
// (EXPENSE_CATEGORY_COLORS in lib/types.ts); keep the two in step.

import type { CSSProperties } from "react";
import type { ExpenseCategory } from "./types";

/** The colour palette for expense categories — the same list the
 *  server action validates. A category with no colour shows a
 *  neutral grey chip and no tint. */
export const EXPENSE_CATEGORY_COLORS = [
  { name: "Green", value: "#16a34a" },
  { name: "Light green", value: "#86efac" },
  { name: "Yellow", value: "#eab308" },
  { name: "Red", value: "#dc2626" },
  { name: "Purple", value: "#9333ea" },
  { name: "Blue", value: "#2563eb" },
  { name: "Orange", value: "#ea580c" },
  { name: "Teal", value: "#0d9488" },
] as const;

/** An expense category as the server returns it once the colour
 *  column exists — `color` is optional here so this compiles
 *  before that lands; a missing colour is just grey. */
export type CategoryWithColor = ExpenseCategory & { color?: string | null };

/** Light tint for a history row of the filtered category: pale
 *  background in the category colour. The coloured left edge is
 *  applied to the row's first cell (see expenses/page.tsx) because
 *  a border on a <tr> does not render with border-collapse. */
export function categoryTintStyle(color: string | null | undefined): CSSProperties | undefined {
  if (!color) return undefined;
  return { backgroundColor: `${color}1a` };
}

export function categoryChipStyle(color: string | null | undefined): CSSProperties {
  return { backgroundColor: color ?? "#9ca3af" };
}
