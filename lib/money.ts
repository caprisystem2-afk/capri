// Money helpers.
// Brief section 6: "Store money as exact decimals (no floating-point
// rounding errors). Display as Rs. with thousand separators."
// We store money as INTEGER paisa everywhere (Rs. 150 = 15000 paisa),
// so all arithmetic is exact integer arithmetic.

/** Convert a rupee amount (e.g. 150, or 150.5) to integer paisa. */
export function toPaisa(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Format integer paisa for display, e.g. 2500000 -> "Rs. 25,000". */
export function formatRs(paisa: number): string {
  // Normalize -0 (from negating a zero amount) so it never shows "Rs. -0".
  const rupees = (paisa === 0 ? 0 : paisa) / 100;
  const formatted = rupees.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `Rs. ${formatted}`;
}

/**
 * Parse a user-typed amount (rupees) into integer paisa.
 * Returns null for empty, non-numeric or negative input.
 * Zero is allowed here; callers that need amount > 0 check separately.
 */
export function parseAmountInput(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(String(value).trim().replace(/,/g, ""));
  if (!Number.isFinite(num) || num < 0) return null;
  return toPaisa(num);
}

/**
 * Parse a user-typed quantity. Quantities may be fractional (e.g. 2.5 kg)
 * but never negative and never non-numeric. Returns null when invalid.
 */
export function parseQtyInput(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(String(value).trim().replace(/,/g, ""));
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/** Today's date as YYYY-MM-DD (local time), the default for date inputs. */
export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
