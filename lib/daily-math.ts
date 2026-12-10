// Daily page (roz ka hisab) arithmetic — pure logic only (no DB,
// no request code), so it is unit-testable without Supabase, like
// lib/vendor-math.ts. Money is integer paisa everywhere.
//
// The Daily page is ONE cash book for a first-time user: bank
// balance at the top, one "Add Entry" button, and every entry
// posts to the right existing ledger automatically (expenses ->
// P&L, vendor payments -> vendor payable, party payments ->
// party balance). The bank balance is derived from ALL cash
// movements of the day — daily entries plus cash movements made
// on other pages (bill payments, expenses, vendor payments) —
// so the closing balance can never drift from the ledgers.

import type {
  DailyBank,
  DailyEntry,
  DailyEntryType,
  Expense,
  Payment,
  VendorPayment,
} from "./types";

export interface DailyTypeMeta {
  type: DailyEntryType;
  /** Label shown in the Add Entry picker (Roman-Urdu friendly). */
  label: string;
  /** Short label for the entries list. */
  shortLabel: string;
  /** Cash direction: money into the bank, or out of it. */
  direction: "in" | "out";
  /** Which name the entry needs: a party, a vendor, an employee,
   *  a vendor only if the user picks one, or nobody. */
  needs: "party" | "vendor" | "employee" | "vendor-optional" | "none";
  /** Ledger the entry posts to, or null for cash-book only. */
  postsTo: "expenses" | "payments" | "vendor_payments" | null;
  /** Expense category the entry files under when it posts an
   *  expense; the category is created on first use. Null when the
   *  user picks the category (other_expense). */
  categoryName: string | null;
}

export const DAILY_ENTRY_TYPES: DailyTypeMeta[] = [
  {
    type: "home_expense",
    label: "Ghar Kharcha (Home Expense)",
    shortLabel: "Ghar Kharcha",
    direction: "out",
    needs: "none",
    postsTo: "expenses",
    categoryName: "Home (Ghar)",
  },
  {
    type: "office_expense",
    label: "Office Kharcha (Office Expense)",
    shortLabel: "Office Kharcha",
    direction: "out",
    needs: "none",
    postsTo: "expenses",
    categoryName: "Office",
  },
  {
    type: "employee_advance",
    label: "Employee Advance (Mulazim ko Advance)",
    shortLabel: "Employee Advance",
    direction: "out",
    needs: "employee",
    // Cash out only: an advance is money the employee still owes
    // back, not a P&L expense. The salary payment is the expense.
    postsTo: null,
    categoryName: null,
  },
  {
    type: "employee_payment",
    label: "Employee Payment / Salary (Tankhwah)",
    shortLabel: "Employee Payment",
    direction: "out",
    needs: "employee",
    postsTo: "expenses",
    categoryName: "Employee Salary",
  },
  {
    type: "vendor_payment",
    label: "Vendor Payment (Vendor ko Payment)",
    shortLabel: "Vendor Payment",
    direction: "out",
    needs: "vendor",
    postsTo: "vendor_payments",
    categoryName: null,
  },
  {
    type: "receivable_received",
    label: "Receivable Received (Party se Payment Mili)",
    shortLabel: "Payment Mili",
    direction: "in",
    needs: "party",
    postsTo: "payments",
    categoryName: null,
  },
  {
    type: "payable_paid",
    label: "Payable Paid (Dena Tha, De Diya)",
    shortLabel: "Payable Paid",
    direction: "out",
    needs: "vendor-optional",
    // With a vendor it pays down that vendor's payable; without
    // one it is a plain expense under "Payable Paid".
    postsTo: "vendor_payments",
    categoryName: "Payable Paid",
  },
  {
    type: "other_income",
    label: "Other Income (Aur Aamdani)",
    shortLabel: "Other Income",
    direction: "in",
    needs: "none",
    postsTo: null,
    categoryName: null,
  },
  {
    type: "other_expense",
    label: "Other Expense (Aur Kharcha)",
    shortLabel: "Other Expense",
    direction: "out",
    needs: "none",
    postsTo: "expenses",
    categoryName: null,
  },
];

const TYPE_META = new Map(DAILY_ENTRY_TYPES.map((m) => [m.type, m]));

export function dailyTypeMeta(type: string): DailyTypeMeta | null {
  return TYPE_META.get(type as DailyEntryType) ?? null;
}

/** Signed cash effect of one daily entry, in paisa. */
export function dailyEntryEffect(entry: Pick<DailyEntry, "entry_type" | "amount">): number {
  const meta = dailyTypeMeta(entry.entry_type);
  if (!meta) return 0;
  return meta.direction === "in" ? entry.amount : -entry.amount;
}

/** One cash movement of a day, from any source. */
export interface CashMovement {
  /** YYYY-MM-DD */
  date: string;
  created_at: string;
  /** Signed paisa: positive = money in, negative = money out. */
  effect: number;
}

/**
 * Every cash movement in the books: daily entries, plus the cash
 * movements made on other pages (party payments in, expenses
 * out, active vendor payments out) that no daily entry created.
 * A ledger row created BY a daily entry is counted once, through
 * the entry itself — never twice.
 */
export function allCashMovements(
  dailyEntries: DailyEntry[],
  payments: Payment[],
  expenses: Expense[],
  vendorPayments: VendorPayment[],
): CashMovement[] {
  const linkedPayments = new Set(
    dailyEntries.filter((e) => e.linked_table === "payments").map((e) => e.linked_id),
  );
  const linkedExpenses = new Set(
    dailyEntries.filter((e) => e.linked_table === "expenses").map((e) => e.linked_id),
  );
  const linkedVendorPayments = new Set(
    dailyEntries
      .filter((e) => e.linked_table === "vendor_payments")
      .map((e) => e.linked_id),
  );

  const movements: CashMovement[] = [];
  for (const e of dailyEntries) {
    movements.push({ date: e.date, created_at: e.created_at, effect: dailyEntryEffect(e) });
  }
  for (const p of payments) {
    if (linkedPayments.has(p.id)) continue;
    movements.push({ date: p.date, created_at: p.created_at, effect: p.amount });
  }
  for (const x of expenses) {
    if (linkedExpenses.has(x.id)) continue;
    movements.push({ date: x.date, created_at: x.created_at, effect: -x.amount });
  }
  for (const v of vendorPayments) {
    if (v.status !== "active" || linkedVendorPayments.has(v.id)) continue;
    movements.push({ date: v.payment_date, created_at: v.created_at, effect: -v.amount });
  }
  return movements;
}

/**
 * Bank/cash opening balance for a day, in paisa. An explicitly
 * set opening ("Bank Balance Set Karo") wins for its day and
 * carries forward: opening(day) = latest set opening on/before
 * the day + net movements from that set day up to (not
 * including) the day. With no set opening anywhere, the book
 * starts at 0 and every movement before the day counts.
 */
export function bankOpeningForDay(
  bankRows: DailyBank[],
  movements: CashMovement[],
  date: string,
): number {
  const set = bankRows
    .filter((r) => r.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  const from = set ? set.date : "";
  const base = set ? set.opening_balance : 0;
  let opening = base;
  for (const m of movements) {
    if (m.date >= from && m.date < date) opening += m.effect;
  }
  return opening;
}

/** Day totals from cash movements: in, out (positive), net. */
export function dayTotals(
  movements: CashMovement[],
  date: string,
): { totalIn: number; totalOut: number; net: number } {
  let totalIn = 0;
  let totalOut = 0;
  for (const m of movements) {
    if (m.date !== date) continue;
    if (m.effect >= 0) totalIn += m.effect;
    else totalOut += -m.effect;
  }
  return { totalIn, totalOut, net: totalIn - totalOut };
}

/** One row of the Daily page entries list. */
export interface DailyRow {
  key: string;
  created_at: string;
  /** "HH:MM" for display. */
  time: string;
  typeLabel: string;
  name: string;
  note: string;
  /** Money in, paisa (0 when the row is money out). */
  amountIn: number;
  /** Money out, paisa (0 when the row is money in). */
  amountOut: number;
  /** Bank balance after this row, paisa. */
  balance: number;
  /** The daily entry behind the row, or null for a cash movement
   *  made on another page (shown read-only, with its source). */
  entry: DailyEntry | null;
  /** Where a non-daily row came from, e.g. "Sales & Billing". */
  source: string | null;
}

function timeOf(createdAt: string): string {
  return createdAt.length >= 16 ? createdAt.slice(11, 16) : "";
}

/**
 * The day's entries list: daily entries (editable) merged with
 * the day's other cash movements (read-only), oldest first, each
 * with the running bank balance after it. The last row's balance
 * is the day's closing balance.
 */
export function buildDailyRows(
  date: string,
  opening: number,
  dailyEntries: DailyEntry[],
  payments: Payment[],
  expenses: Expense[],
  vendorPayments: VendorPayment[],
  names: {
    partyName: Map<string, string>;
    vendorName: Map<string, string>;
    categoryName: Map<string, string>;
    invoiceNo: Map<string, string>;
  },
): DailyRow[] {
  const linkedPayments = new Set(
    dailyEntries.filter((e) => e.linked_table === "payments").map((e) => e.linked_id),
  );
  const linkedExpenses = new Set(
    dailyEntries.filter((e) => e.linked_table === "expenses").map((e) => e.linked_id),
  );
  const linkedVendorPayments = new Set(
    dailyEntries
      .filter((e) => e.linked_table === "vendor_payments")
      .map((e) => e.linked_id),
  );

  type Pending = Omit<DailyRow, "balance" | "time"> & { effect: number };
  const pending: Pending[] = [];

  for (const e of dailyEntries) {
    if (e.date !== date) continue;
    const meta = dailyTypeMeta(e.entry_type);
    const effect = dailyEntryEffect(e);
    const name =
      (e.party_id && names.partyName.get(e.party_id)) ||
      (e.vendor_id && names.vendorName.get(e.vendor_id)) ||
      e.employee_name ||
      "";
    pending.push({
      key: `daily-${e.id}`,
      created_at: e.created_at,
      typeLabel: meta?.shortLabel ?? e.entry_type,
      name,
      note: e.note,
      amountIn: effect > 0 ? effect : 0,
      amountOut: effect < 0 ? -effect : 0,
      entry: e,
      source: null,
      effect,
    });
  }
  for (const p of payments) {
    if (p.date !== date || linkedPayments.has(p.id)) continue;
    const invNo = p.invoice_id ? names.invoiceNo.get(p.invoice_id) : undefined;
    pending.push({
      key: `payment-${p.id}`,
      created_at: p.created_at,
      typeLabel: "Payment Mili",
      name: names.partyName.get(p.party_id) ?? "",
      note: invNo ? `Bill ${invNo}` : p.remarks,
      amountIn: p.amount,
      amountOut: 0,
      entry: null,
      source: "Sales & Billing / Parties",
      effect: p.amount,
    });
  }
  for (const x of expenses) {
    if (x.date !== date || linkedExpenses.has(x.id)) continue;
    pending.push({
      key: `expense-${x.id}`,
      created_at: x.created_at,
      typeLabel: "Kharcha (Expense)",
      name: names.categoryName.get(x.category_id) ?? "",
      note: x.description,
      amountIn: 0,
      amountOut: x.amount,
      entry: null,
      source: "Expenses",
      effect: -x.amount,
    });
  }
  for (const v of vendorPayments) {
    if (v.payment_date !== date || v.status !== "active" || linkedVendorPayments.has(v.id)) {
      continue;
    }
    const invNo = v.invoice_id ? names.invoiceNo.get(v.invoice_id) : undefined;
    pending.push({
      key: `vendorpayment-${v.id}`,
      created_at: v.created_at,
      typeLabel: "Vendor Payment",
      name: names.vendorName.get(v.vendor_id) ?? "",
      note: invNo ? `Bill ${invNo}` : (v.note ?? ""),
      amountIn: 0,
      amountOut: v.amount,
      entry: null,
      source: "Vendors",
      effect: -v.amount,
    });
  }

  pending.sort((a, b) =>
    a.created_at === b.created_at
      ? a.key.localeCompare(b.key)
      : a.created_at.localeCompare(b.created_at),
  );

  let balance = opening;
  return pending.map((p) => {
    balance += p.effect;
    return {
      key: p.key,
      created_at: p.created_at,
      time: timeOf(p.created_at),
      typeLabel: p.typeLabel,
      name: p.name,
      note: p.note,
      amountIn: p.amountIn,
      amountOut: p.amountOut,
      balance,
      entry: p.entry,
      source: p.source,
    };
  });
}

export interface EmployeeAdvanceRow {
  name: string;
  /** Total advance given, paisa. */
  advance: number;
  /** Total salary/payment given, paisa. */
  payment: number;
  /** Advance still outstanding: advances minus payments, never
   *  below 0 (a payment first settles the advance). */
  balance: number;
}

/** Per-employee advance summary from daily entries. */
export function employeeAdvanceSummary(entries: DailyEntry[]): EmployeeAdvanceRow[] {
  const byName = new Map<string, { advance: number; payment: number }>();
  for (const e of entries) {
    if (!e.employee_name) continue;
    if (e.entry_type !== "employee_advance" && e.entry_type !== "employee_payment") continue;
    const row = byName.get(e.employee_name) ?? { advance: 0, payment: 0 };
    if (e.entry_type === "employee_advance") row.advance += e.amount;
    else row.payment += e.amount;
    byName.set(e.employee_name, row);
  }
  return [...byName.entries()]
    .map(([name, r]) => ({
      name,
      advance: r.advance,
      payment: r.payment,
      balance: Math.max(0, r.advance - r.payment),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Employee names already used, for the Add Entry picker. */
export function knownEmployeeNames(entries: DailyEntry[]): string[] {
  const names = new Set<string>();
  for (const e of entries) {
    if (e.employee_name) names.add(e.employee_name);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}
