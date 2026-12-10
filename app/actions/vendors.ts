// Vendor server actions (Smart View vendors pattern, adapted to
// Capri: the vendor is attached to the BILL, and a bill's vendor
// cost is the sum of its lines' purchase values).
// A vendor is never hard-deleted: deleting deactivates it, so old
// bills keep their vendor link and their payment history. Vendor
// payments are never deleted either: voiding keeps the row as a
// struck-through record with a reason. Overpayments are blocked:
// a payment above the bill's remaining vendor balance is refused
// with an exact message, never recorded.
// A standalone vendor payment (invoice_id null) pays down the
// vendor's balance without a bill — e.g. opening/old dues. It is
// refused above the closing balance (payable), and it never
// becomes a P&L expense (see lib/calc.ts).

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getAllVendors,
  getInvoiceItems,
  getInvoices,
  getOrganizationId,
  getVendorPayments,
  getVendors,
} from "@/lib/db";
import { formatRs, parseAmountInput, todayISO } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import {
  billVendorCost,
  overpaymentMessage,
  standaloneOverpaymentMessage,
  vendorClosingBalance,
  vendorPendingForBill,
  vendorTotals,
} from "@/lib/vendor-math";

export type VendorActionState = { ok: boolean; message: string };

const fail = (message: string): VendorActionState => ({ ok: false, message });
const done = (message: string): VendorActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Other"] as const;

/** True when the live database has no vendors.opening_balance
 *  column yet (PostgREST PGRST204 / Postgres 42703): the write is
 *  retried without the column so vendor entry keeps working until
 *  capri-vendor-opening-balance.sql is run in Supabase. */
function isMissingOpeningBalanceColumn(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message ?? "";
  return (
    message.includes("opening_balance") &&
    (error.code === "PGRST204" ||
      error.code === "42703" ||
      message.includes("column"))
  );
}

const OPENING_NOT_SAVED_NOTE =
  " Note: the opening balance was not saved yet — run " +
  "capri-daily-page.sql in Supabase, then edit this " +
  "vendor to set it.";

/** True when the live database still requires every vendor
 *  payment to name a bill (vendor_payments.invoice_id is NOT
 *  NULL): a standalone payment insert fails with Postgres 23502
 *  until capri-vendor-opening-balance.sql is run in Supabase. */
function isMissingStandalonePaymentSupport(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message ?? "";
  return (
    message.includes("invoice_id") &&
    (error.code === "23502" || message.includes("not-null"))
  );
}

const STANDALONE_NEEDS_SQL_MESSAGE =
  "Payments without a bill need the database update first — " +
  "run capri-vendor-opening-balance.sql in Supabase, then " +
  "record this payment again. Nothing was saved.";

function validDate(raw: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function revalidateVendorPages(vendorId?: string): void {
  revalidatePath("/vendors");
  if (vendorId) revalidatePath(`/vendors/${vendorId}`);
  revalidatePath("/sales");
  revalidatePath("/reports/profit-loss");
  revalidatePath("/");
}

export async function addVendorAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  const companyName = String(formData.get("company_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const openingBalance = parseAmountInput(
    String(formData.get("opening_balance") ?? ""),
  );
  if (!name) return fail("Vendor name is required.");
  if (openingBalance === null) {
    return fail("Opening balance must be a valid amount (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupVendor = await findRecentDuplicate("vendors", {
    organization_id: orgId,
    name,
    phone: phone === "" ? null : phone,
  });
  if (dupVendor) return done(`Vendor "${name}" added.`);

  const supabase = await createClient();
  const base = {
    organization_id: orgId,
    name,
    company_name: companyName === "" ? null : companyName,
    phone: phone === "" ? null : phone,
    is_active: true,
  };
  let { error } = await supabase
    .from("vendors")
    .insert({ ...base, opening_balance: openingBalance });
  let openingSaved = true;
  if (error && isMissingOpeningBalanceColumn(error)) {
    // Live database without the column yet: save the vendor
    // without it rather than failing the entry.
    ({ error } = await supabase.from("vendors").insert(base));
    openingSaved = false;
  }
  if (error) return fail(error.message);

  revalidatePath("/vendors");
  revalidatePath("/");
  return done(
    `Vendor "${name}" added.` +
      (!openingSaved && openingBalance > 0 ? OPENING_NOT_SAVED_NOTE : ""),
  );
}

export async function updateVendorAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const companyName = String(formData.get("company_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const openingBalance = parseAmountInput(
    String(formData.get("opening_balance") ?? ""),
  );
  if (!id) return fail("Missing vendor.");
  if (!name) return fail("Vendor name is required.");
  if (openingBalance === null) {
    return fail("Opening balance must be a valid amount (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const base = {
    name,
    company_name: companyName === "" ? null : companyName,
    phone: phone === "" ? null : phone,
  };
  let { data: updated, error } = await supabase
    .from("vendors")
    .update({ ...base, opening_balance: openingBalance })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  let openingSaved = true;
  if (error && isMissingOpeningBalanceColumn(error)) {
    // Live database without the column yet: save the rest of the
    // edit rather than failing it.
    ({ data: updated, error } = await supabase
      .from("vendors")
      .update(base)
      .eq("id", id)
      .eq("organization_id", orgId)
      .select()
      .single());
    openingSaved = false;
  }
  if (error || !updated) return fail("Vendor not found.");

  revalidateVendorPages(id);
  return done(
    `Vendor "${name}" updated.` +
      (!openingSaved && openingBalance > 0 ? OPENING_NOT_SAVED_NOTE : ""),
  );
}

/**
 * "Delete" deactivates, never hard-deletes: bills already linked to
 * this vendor keep their vendor, and the vendor row stays for old
 * bills and payment history. The vendor disappears from the New
 * Bill picker, but stays on the Vendors list marked Deactivated,
 * where it can be reactivated (reactivateVendorAction).
 */
export async function deleteVendorAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  const supabase = await createClient();
  await supabase
    .from("vendors")
    .update({ is_active: false })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidateVendorPages(id);
}

/** Reactivate a deactivated vendor (mirrors the Products
 *  Deactivate/Reactivate pattern): the vendor comes back to the
 *  New Bill picker. Old bills linked to it never lost the link. */
export async function reactivateVendorAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  const supabase = await createClient();
  await supabase
    .from("vendors")
    .update({ is_active: true })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidateVendorPages(id);
}

export async function recordVendorPaymentAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const vendorId = String(formData.get("vendor_id") ?? "");
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const paymentDateRaw = String(formData.get("payment_date") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim();
  const reference = String(formData.get("reference") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!vendorId) return fail("Select a vendor.");
  if (!invoiceId) return fail("Select a bill to pay against.");
  const vendors = await getVendors();
  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) return fail("Vendor not found.");
  const invoices = await getInvoices();
  const invoice = invoices.find((i) => i.id === invoiceId);
  if (!invoice || invoice.vendor_id !== vendorId) {
    return fail("Bill not found for this vendor.");
  }
  if (amount === null || amount <= 0) {
    return fail("Vendor payment amount must be more than zero.");
  }
  const paymentDate =
    paymentDateRaw === "" ? todayISO() : validDate(paymentDateRaw);
  if (paymentDate === null) {
    return fail("Payment date must be a valid date.");
  }
  if (method !== "" && !(PAYMENT_METHODS as readonly string[]).includes(method)) {
    return fail("Please choose a valid payment method.");
  }

  // Remaining vendor balance for this bill: bill cost (sum of line
  // purchase values) minus ACTIVE vendor payments on it. Voided
  // payments do not count. A payment above it is refused outright.
  const [items, allPayments] = await Promise.all([
    getInvoiceItems(invoiceId),
    getVendorPayments(),
  ]);
  const cost = billVendorCost(items);
  const billPayments = allPayments.filter((p) => p.invoice_id === invoiceId);
  const pending = vendorPendingForBill(cost, billPayments);
  if (amount > pending) return fail(overpaymentMessage(amount, pending));

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupVp = await findRecentDuplicate("vendor_payments", {
    organization_id: orgId,
    vendor_id: vendorId,
    invoice_id: invoiceId,
    amount,
    payment_date: paymentDate,
    status: "active",
  });
  if (dupVp) {
    return done(
      `Vendor payment of ${formatRs(amount)} recorded for Bill ${invoice.invoice_no}. ` +
        `Remaining vendor balance: ${formatRs(pending - amount)}.`,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.from("vendor_payments").insert({
    organization_id: orgId,
    invoice_id: invoiceId,
    vendor_id: vendorId,
    amount,
    payment_date: paymentDate,
    method: method === "" ? null : method,
    reference: reference === "" ? null : reference,
    note: note === "" ? null : note,
    status: "active",
  });
  if (error) return fail(error.message);

  revalidateVendorPages(vendorId);
  return done(
    `Vendor payment of ${formatRs(amount)} recorded for Bill ${invoice.invoice_no}. ` +
      `Remaining vendor balance: ${formatRs(pending - amount)}.`,
  );
}

/**
 * Record a standalone vendor payment: money paid to the vendor
 * without a bill, e.g. against the opening (old) balance. It
 * reduces the closing balance (payable) only — it never becomes a
 * P&L expense, because the goods were already counted via
 * bills/opening. Refused above the current closing balance, like
 * bill payments are refused above a bill's remaining balance.
 * Every vendor may be paid this way, deactivated ones included:
 * old dues are exactly what this is for. Voiding (with a reason)
 * removes its effect, like any vendor payment.
 */
export async function recordStandaloneVendorPaymentAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const vendorId = String(formData.get("vendor_id") ?? "");
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const paymentDateRaw = String(formData.get("payment_date") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim();
  const reference = String(formData.get("reference") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!vendorId) return fail("Select a vendor.");
  const vendors = await getAllVendors();
  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) return fail("Vendor not found.");
  if (amount === null || amount <= 0) {
    return fail("Vendor payment amount must be more than zero.");
  }
  const paymentDate =
    paymentDateRaw === "" ? todayISO() : validDate(paymentDateRaw);
  if (paymentDate === null) {
    return fail("Payment date must be a valid date.");
  }
  if (method !== "" && !(PAYMENT_METHODS as readonly string[]).includes(method)) {
    return fail("Please choose a valid payment method.");
  }

  // Current closing balance (payable): opening + purchases − paid
  // (bill-linked and standalone payments together). A payment
  // above it is refused outright, never recorded.
  const [invoices, items, allPayments] = await Promise.all([
    getInvoices(),
    getInvoiceItems(),
    getVendorPayments(),
  ]);
  const totals =
    vendorTotals(invoices, items, allPayments).get(vendorId) ??
    { cost: 0, paid: 0, records: 0 };
  const closing = vendorClosingBalance(vendor.opening_balance, totals);
  if (amount > closing) {
    return fail(standaloneOverpaymentMessage(amount, closing));
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupStandalone = await findRecentDuplicate("vendor_payments", {
    organization_id: orgId,
    vendor_id: vendorId,
    invoice_id: null,
    amount,
    payment_date: paymentDate,
    status: "active",
  });
  if (dupStandalone) {
    return done(
      `Vendor payment of ${formatRs(amount)} recorded for ${vendor.name}. ` +
        `Remaining closing balance (payable): ${formatRs(closing - amount)}.`,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.from("vendor_payments").insert({
    organization_id: orgId,
    invoice_id: null,
    vendor_id: vendorId,
    amount,
    payment_date: paymentDate,
    method: method === "" ? null : method,
    reference: reference === "" ? null : reference,
    note: note === "" ? null : note,
    status: "active",
  });
  if (error && isMissingStandalonePaymentSupport(error)) {
    // Live database before the SQL update: say exactly what to
    // run instead of showing a raw database error.
    return fail(STANDALONE_NEEDS_SQL_MESSAGE);
  }
  if (error) return fail(error.message);

  revalidateVendorPages(vendorId);
  return done(
    `Vendor payment of ${formatRs(amount)} recorded for ${vendor.name}. ` +
      `Remaining closing balance (payable): ${formatRs(closing - amount)}.`,
  );
}

export async function voidVendorPaymentAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const paymentId = String(formData.get("vendor_payment_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!paymentId) return fail("Vendor payment is required.");
  if (!reason) return fail("A reason is required to void a vendor payment.");

  const payments = await getVendorPayments();
  const payment = payments.find((p) => p.id === paymentId);
  if (!payment) return fail("Vendor payment not found.");
  if (payment.status === "voided") {
    return fail("This vendor payment is already voided.");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("vendor_payments")
    .update({
      status: "voided",
      void_reason: reason,
      voided_at: new Date().toISOString(),
    })
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Vendor payment not found.");

  revalidateVendorPages(payment.vendor_id);
  return done(
    `Vendor payment of ${formatRs(payment.amount)} voided. ` +
      `The remaining vendor balance is back up by that amount.`,
  );
}

/**
 * Edit an ACTIVE vendor payment (amount, date, method, reference,
 * note). Voided payments stay frozen — voiding is the delete.
 * The new amount may not exceed what the bill (or the closing
 * balance, for standalone payments) still allows once this
 * payment's old amount is credited back.
 */
export async function updateVendorPaymentAction(
  _prev: VendorActionState,
  formData: FormData,
): Promise<VendorActionState> {
  await requireAuth();
  const paymentId = String(formData.get("vendor_payment_id") ?? "");
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const paymentDateRaw = String(formData.get("payment_date") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim();
  const reference = String(formData.get("reference") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!paymentId) return fail("Vendor payment is required.");

  const payments = await getVendorPayments();
  const payment = payments.find((p) => p.id === paymentId);
  if (!payment) return fail("Vendor payment not found.");
  if (payment.status === "voided") {
    return fail("This vendor payment is voided and cannot be edited. Record a new payment instead.");
  }
  if (amount === null || amount <= 0) {
    return fail("Vendor payment amount must be more than zero.");
  }
  const paymentDate =
    paymentDateRaw === "" ? todayISO() : validDate(paymentDateRaw);
  if (paymentDate === null) {
    return fail("Payment date must be a valid date.");
  }
  if (method !== "" && !(PAYMENT_METHODS as readonly string[]).includes(method)) {
    return fail("Please choose a valid payment method.");
  }

  const vendors = await getAllVendors();
  const vendor = vendors.find((v) => v.id === payment.vendor_id);
  if (!vendor) return fail("Vendor not found.");

  const [invoices, items] = await Promise.all([getInvoices(), getInvoiceItems()]);
  if (payment.invoice_id) {
    const billItems = items.filter((it) => it.invoice_id === payment.invoice_id);
    const cost = billVendorCost(billItems);
    const billPayments = payments.filter((p) => p.invoice_id === payment.invoice_id);
    const pending = vendorPendingForBill(cost, billPayments);
    const allowed = pending + payment.amount;
    if (amount > allowed) return fail(overpaymentMessage(amount, allowed));
  } else {
    const totals =
      vendorTotals(invoices, items, payments).get(payment.vendor_id) ??
      { cost: 0, paid: 0, records: 0 };
    const closing = vendorClosingBalance(vendor.opening_balance, totals);
    const allowed = closing + payment.amount;
    if (amount > allowed) {
      return fail(standaloneOverpaymentMessage(amount, allowed));
    }
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("vendor_payments")
    .update({
      amount,
      payment_date: paymentDate,
      method: method === "" ? null : method,
      reference: reference === "" ? null : reference,
      note: note === "" ? null : note,
    })
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Vendor payment not found.");

  revalidateVendorPages(payment.vendor_id);
  return done(`Vendor payment updated to ${formatRs(amount)} for ${vendor.name}.`);
}
