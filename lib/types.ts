// Types for the Simple Trading & Stock Management Software.
// Based on the Developer Brief v1.0, section 5 (Suggested Data Structure).
// Money is ALWAYS stored as integer paisa (Rs. 150 = 15000). See lib/money.ts.

export type Unit = "pcs" | "kg" | "bag" | "carton" | string;

export interface Product {
  id: string;
  name: string;
  unit: string;
  /** Purchase rate in paisa, kept for old rows only. Products carry
   *  no rates any more: nothing new writes or reads this, and the
   *  bill line's purchase value is typed on the bill itself. */
  purchase_rate: number;
  /** Sale rate in paisa, kept for old rows only (same as above). */
  sale_rate: number;
  /** Opening stock quantity (units). */
  opening_stock: number;
  /** Optional product code, e.g. "A-001". */
  code: string;
  /** Highlight the row when available stock falls to this level or below. */
  low_stock_level: number | null;
  /** Deactivated products are hidden from new bills/stock-in, never deleted. */
  is_active: boolean;
  created_at: string; // ISO date-time
}

export type MovementType = "opening" | "in" | "sale" | "adjustment";

export interface StockMovement {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  product_id: string;
  type: MovementType;
  qty_in: number;
  qty_out: number;
  /** Rate in paisa at the time of the movement (purchase rate for in/opening). */
  rate: number | null;
  /** e.g. "invoice" when type is "sale". */
  ref_type: string | null;
  /** e.g. the invoice number when type is "sale". */
  ref_id: string | null;
  remarks: string;
  created_at: string; // ISO date-time
}

export interface Party {
  id: string;
  name: string;
  phone: string;
  address: string;
  /** Opening (previous) balance in paisa. */
  opening_balance: number;
  city: string;
  notes: string;
  is_active: boolean;
  created_at: string;
}

export interface Invoice {
  id: string;
  /** Sequential, unique, never reused. Prefix comes from settings. */
  invoice_no: string;
  /** YYYY-MM-DD */
  date: string;
  party_id: string;
  /** The vendor this bill's goods were bought from, if any. */
  vendor_id: string | null;
  /** The vendor's own reference for this bill, if any. */
  vendor_reference: string | null;
  /** Sum of line totals, in paisa. */
  bill_total: number;
  /** Party balance before this bill, in paisa (snapshot for printing). */
  previous_balance: number;
  /** Amount paid on this bill, in paisa. */
  paid_amount: number;
  /** previous_balance + bill_total - paid_amount, in paisa. */
  remaining_balance: number;
  created_at: string;
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  product_id: string;
  qty: number;
  /** Sale rate used on this bill, in paisa. */
  rate: number;
  /** qty * rate, in paisa. */
  line_total: number;
  /** Purchase rate at the time of sale, in paisa. Keeps profit accurate
   *  even if the product rate changes later (Brief section 6). */
  purchase_rate_at_sale: number;
}

export interface Payment {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  party_id: string;
  /** Linked invoice, null for standalone "Receive Payment" entries. */
  invoice_id: string | null;
  /** Amount in paisa. */
  amount: number;
  remarks: string;
  created_at: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  /** Colour from the preset palette, or null for none (the UI falls
   *  back to a neutral chip). See EXPENSE_CATEGORY_COLORS. */
  color: string | null;
  is_active: boolean;
}

/** The preset palette for expense-category colours. The add / rename
 *  form offers exactly these (plus "No colour"); the server action
 *  rejects anything else. Keep in step with the form's copy. */
export const EXPENSE_CATEGORY_COLORS = [
  "#16a34a",
  "#86efac",
  "#eab308",
  "#dc2626",
  "#9333ea",
  "#2563eb",
  "#ea580c",
  "#0d9488",
] as const;

/** A vendor (supplier) the business buys goods from. */
export interface Vendor {
  id: string;
  name: string;
  company_name: string | null;
  phone: string | null;
  notes: string | null;
  /** Opening (previous) balance in paisa: money already owed to
   *  this vendor before the first bill recorded here. Mirrors the
   *  party opening balance. Rows read before the column existed
   *  come back as 0 (see lib/db.ts). */
  opening_balance: number;
  /** Deactivated vendors are hidden from lists and new bills, never
   *  deleted: old bills keep their vendor link. */
  is_active: boolean;
  created_at: string; // ISO date-time
}

/** A payment made to a vendor: against one bill's vendor cost, or
 *  standalone (invoice_id null) against the vendor's balance —
 *  e.g. paying opening/old dues. */
export interface VendorPayment {
  id: string;
  /** The bill this payment is against; null when standalone. */
  invoice_id: string | null;
  vendor_id: string;
  /** Amount in paisa. */
  amount: number;
  /** YYYY-MM-DD */
  payment_date: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  /** Voided payments are kept as struck-through rows, never deleted. */
  status: "active" | "voided";
  void_reason: string | null;
  voided_at: string | null;
  created_at: string; // ISO date-time
}

export interface Expense {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  category_id: string;
  /** Amount in paisa. */
  amount: number;
  description: string;
  created_at: string;
}

/**
 * Daily page (roz ka hisab) entry kinds. Money in/out of the
 * bank/cash book is derived from the kind — see lib/daily-math.ts.
 * Each kind posts to the existing ledgers automatically:
 * expenses, party payments, or vendor payments.
 */
export type DailyEntryType =
  | "home_expense"
  | "office_expense"
  | "employee_advance"
  | "employee_payment"
  | "vendor_payment"
  | "receivable_received"
  | "payable_paid"
  | "other_income"
  | "other_expense";

/** One row of the Daily page cash book. The row is the journal:
 *  linked_table/linked_id point at the ledger row it created
 *  (an expense, a party payment, or a vendor payment), so editing
 *  or deleting the daily entry reverses that ledger effect. Kinds
 *  that post nowhere (other income, employee advance) have both
 *  null — they move the bank balance only. */
export interface DailyEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  entry_type: DailyEntryType;
  /** Amount in paisa, always positive; direction comes from the type. */
  amount: number;
  party_id: string | null;
  vendor_id: string | null;
  /** Free-text employee name for advance/payment entries. */
  employee_name: string | null;
  /** Expense category used when the entry posted an expense. */
  category_id: string | null;
  note: string;
  linked_table: "expenses" | "payments" | "vendor_payments" | null;
  linked_id: string | null;
  created_at: string; // ISO date-time
}

/** An explicitly set bank/cash opening balance for one day
 *  ("Bank Balance Set Karo"). Days without a row carry the
 *  previous day's closing forward — see lib/daily-math.ts. */
export interface DailyBank {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Opening balance in paisa. */
  opening_balance: number;
  created_at: string; // ISO date-time
}

/** One free detail line on the Daily Stock page ("Aaj Factory
 *  Mein Kya Aaya"): wrapper/dabba/carton/cheeni that arrived and
 *  where it went. Deliberately NOT linked to stock or ledgers —
 *  the client copies from here into the khata himself while he
 *  learns the system. Needs capri-daily-stock.sql; until it is
 *  run the section shows a run-the-SQL message. */
export interface DailyStockDetail {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Cheez ka naam, e.g. "Wrapper", "Cheeni". */
  item_name: string;
  /** Free-text quantity as written, e.g. "50 carton", "10 kg". */
  qty_text: string;
  /** Kidhar gaya / note. */
  note: string;
  created_at: string; // ISO date-time
}

export interface Settings {
  business_name: string;
  address: string;
  phone: string;
  invoice_prefix: string;
  /** Highest invoice number ever issued (never goes down, even when a
   *  bill is deleted) — so invoice numbers are never reused. */
  last_invoice_no?: number;
}

