// Types for the Simple Trading & Stock Management Software.
// Based on the Developer Brief v1.0, section 5 (Suggested Data Structure).
// Money is ALWAYS stored as integer paisa (Rs. 150 = 15000). See lib/money.ts.

export type Unit = "pcs" | "kg" | "bag" | "carton" | string;

export interface Product {
  id: string;
  name: string;
  unit: string;
  /** Purchase rate in paisa. */
  purchase_rate: number;
  /** Sale rate in paisa. */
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
  is_active: boolean;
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

export interface Settings {
  business_name: string;
  address: string;
  phone: string;
  invoice_prefix: string;
  /** Highest invoice number ever issued (never goes down, even when a
   *  bill is deleted) — so invoice numbers are never reused. */
  last_invoice_no?: number;
}

export interface Session {
  /** Random token stored in the session cookie. */
  token: string;
  /** ISO date-time when the session expires (24h after login). */
  expires_at: string;
  created_at: string;
}

/** All JSON tables kept under data/. */
export type TableName =
  | "products"
  | "stock_movements"
  | "parties"
  | "invoices"
  | "invoice_items"
  | "payments"
  | "expense_categories"
  | "expenses"
  | "settings"
  | "sessions";

export type TableData = {
  products: Product[];
  stock_movements: StockMovement[];
  parties: Party[];
  invoices: Invoice[];
  invoice_items: InvoiceItem[];
  payments: Payment[];
  expense_categories: ExpenseCategory[];
  expenses: Expense[];
  settings: Settings;
  sessions: Session[];
};
