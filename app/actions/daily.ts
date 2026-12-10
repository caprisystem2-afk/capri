// Daily page (roz ka hisab) server actions.
// One "Add Entry" posts to the right existing ledger automatically:
//   home/office/other expense, employee salary -> expenses (P&L)
//   receivable received                         -> payments
//   vendor payment / payable paid (with vendor) -> vendor_payments
//   employee advance, other income              -> cash book only
// The daily_entries row links to the ledger row it created, so
// editing or deleting the entry reverses that ledger effect
// (vendor payments are voided, never deleted — same rule as the
// Vendors module). Until capri-daily-page.sql is run on the live
// database, every action answers with a clear run-the-SQL
// message and saves nothing; the rest of the app is unaffected.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getAllVendors,
  getDailyEntries,
  getExpenseCategories,
  getInvoiceItems,
  getInvoices,
  getOrganizationId,
  getParties,
  getVendorPayments,
  isMissingTable,
} from "@/lib/db";
import { formatRs, parseAmountInput, todayISO } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import { dailyTypeMeta } from "@/lib/daily-math";
import {
  standaloneOverpaymentMessage,
  vendorClosingBalance,
  vendorTotals,
} from "@/lib/vendor-math";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

const NEEDS_SQL_MESSAGE =
  "Daily page ke liye pehle database update chalana hai — " +
  "Supabase mein capri-daily-page.sql run karo, phir ye entry dobara add karo. " +
  "Abhi kuch save nahi hua.";

const VENDOR_STANDALONE_NEEDS_SQL =
  "Vendor ko bill ke baghair payment ke liye pehle database update chalana hai — " +
  "Supabase mein capri-daily-page.sql run karo, phir ye entry dobara add karo. " +
  "Abhi kuch save nahi hua.";

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

/** True when vendors.opening_balance does not exist yet (same
 *  fallback as app/actions/vendors.ts): quick-added vendors save
 *  without it until the SQL is run. */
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

/** True when vendor_payments.invoice_id is still NOT NULL, so a
 *  standalone (no-bill) vendor payment cannot be inserted yet. */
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

function revalidateDailyPages(partyId?: string | null, vendorId?: string | null): void {
  revalidatePath("/daily");
  revalidatePath("/");
  revalidatePath("/expenses");
  revalidatePath("/reports/profit-loss");
  revalidatePath("/parties");
  if (partyId) revalidatePath(`/parties/${partyId}`);
  revalidatePath("/vendors");
  if (vendorId) revalidatePath(`/vendors/${vendorId}`);
}

/** Find an active expense category by name, creating it on first
 *  use (the Daily page files home/office/salary under their own
 *  categories without making a first-time user set them up). */
async function resolveCategoryId(
  orgId: string,
  name: string,
): Promise<string | null> {
  const categories = await getExpenseCategories();
  const existing = categories.find(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
  if (existing) return existing.id;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expense_categories")
    .insert({ organization_id: orgId, name, color: null, is_active: true })
    .select()
    .single();
  if (error || !data) return null;
  return (data as { id: string }).id;
}

interface ParsedEntry {
  date: string;
  type: string;
  amount: number;
  note: string;
  partyId: string | null;
  vendorId: string | null;
  employeeName: string | null;
  categoryId: string | null;
}

/** Read + validate the shared Add/Edit entry form. Quick-add: a
 *  typed new party/vendor name creates that party/vendor inline,
 *  so a first-time user never has to leave the Daily page. */
async function parseEntryForm(
  formData: FormData,
  orgId: string,
): Promise<ParsedEntry | ActionState> {
  const type = String(formData.get("entry_type") ?? "");
  const meta = dailyTypeMeta(type);
  if (!meta) return fail("Entry ki type select karo.");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  if (amount === null || amount <= 0) {
    return fail("Amount 0 se zyada hona chahiye.");
  }
  const note = String(formData.get("note") ?? "").trim();

  let partyId: string | null = null;
  let vendorId: string | null = null;
  let employeeName: string | null = null;
  let categoryId: string | null = null;

  const supabase = await createClient();

  if (meta.needs === "party") {
    const selected = String(formData.get("party_id") ?? "");
    const newName = String(formData.get("new_party_name") ?? "").trim();
    if (selected) {
      const parties = await getParties();
      const party = parties.find((p) => p.id === selected && p.is_active);
      if (!party) return fail("Party nahi mili. Dobara select karo.");
      partyId = party.id;
    } else if (newName) {
      const opening = parseAmountInput(String(formData.get("new_party_opening") ?? "")) ?? 0;
      const { data, error } = await supabase
        .from("parties")
        .insert({
          organization_id: orgId,
          name: newName,
          phone: "",
          address: "",
          opening_balance: opening,
          city: "",
          notes: "",
          is_active: true,
        })
        .select()
        .single();
      if (error || !data) return fail(error?.message ?? "Party add nahi hui.");
      partyId = (data as { id: string }).id;
    } else {
      return fail("Party select karo, ya nayi party ka naam likho.");
    }
  }

  if (meta.needs === "vendor" || meta.needs === "vendor-optional") {
    const selected = String(formData.get("vendor_id") ?? "");
    const newName = String(formData.get("new_vendor_name") ?? "").trim();
    if (selected) {
      const vendors = await getAllVendors();
      const vendor = vendors.find((v) => v.id === selected);
      if (!vendor) return fail("Vendor nahi mila. Dobara select karo.");
      vendorId = vendor.id;
    } else if (newName) {
      const opening = parseAmountInput(String(formData.get("new_vendor_opening") ?? "")) ?? 0;
      const base = {
        organization_id: orgId,
        name: newName,
        company_name: null,
        phone: null,
        is_active: true,
      };
      let { data, error } = await supabase
        .from("vendors")
        .insert({ ...base, opening_balance: opening })
        .select()
        .single();
      if (error && isMissingOpeningBalanceColumn(error)) {
        ({ data, error } = await supabase.from("vendors").insert(base).select().single());
      }
      if (error || !data) return fail(error?.message ?? "Vendor add nahi hua.");
      vendorId = (data as { id: string }).id;
    } else if (meta.needs === "vendor") {
      return fail("Vendor select karo, ya naye vendor ka naam likho.");
    }
  }

  if (meta.needs === "employee") {
    employeeName = String(formData.get("employee_name") ?? "").trim();
    if (!employeeName) return fail("Employee ka naam likho.");
  }

  if (meta.postsTo === "expenses") {
    if (meta.categoryName) {
      categoryId = await resolveCategoryId(orgId, meta.categoryName);
    } else {
      // other_expense: the user picks a category, or it files
      // under "Other" (created on first use).
      const selectedCategory = String(formData.get("category_id") ?? "");
      if (selectedCategory) {
        const categories = await getExpenseCategories();
        const category = categories.find((c) => c.id === selectedCategory && c.is_active);
        if (!category) return fail("Category nahi mili. Dobara select karo.");
        categoryId = category.id;
      } else {
        categoryId = await resolveCategoryId(orgId, "Other");
      }
    }
    if (!categoryId) return fail("Expense category save nahi hui. Dobara try karo.");
  }

  return { date, type, amount, note, partyId, vendorId, employeeName, categoryId };
}

/** Post the ledger row for an entry. Returns the linked table/id
 *  (both null for cash-book-only kinds), or an ActionState error. */
async function postLedgerRow(
  orgId: string,
  entry: ParsedEntry,
): Promise<
  | { linked_table: "expenses" | "payments" | "vendor_payments" | null; linked_id: string | null }
  | ActionState
> {
  const meta = dailyTypeMeta(entry.type);
  if (!meta) return fail("Entry ki type select karo.");
  const supabase = await createClient();

  // payable_paid without a vendor is a plain expense; with a
  // vendor it pays down that vendor's payable.
  const postsTo =
    entry.type === "payable_paid" && !entry.vendorId ? "expenses" : meta.postsTo;

  if (postsTo === "expenses") {
    const categoryId =
      entry.categoryId ??
      (entry.type === "payable_paid"
        ? await resolveCategoryId(orgId, "Payable Paid")
        : null);
    if (!categoryId) return fail("Expense category save nahi hui. Dobara try karo.");
    const description =
      entry.employeeName && entry.type === "employee_payment"
        ? `${entry.employeeName}${entry.note ? ` — ${entry.note}` : ""}`
        : entry.note;
    const { data, error } = await supabase
      .from("expenses")
      .insert({
        organization_id: orgId,
        date: entry.date,
        category_id: categoryId,
        amount: entry.amount,
        description,
      })
      .select()
      .single();
    if (error || !data) return fail(error?.message ?? "Expense save nahi hua.");
    return { linked_table: "expenses", linked_id: (data as { id: string }).id };
  }

  if (postsTo === "payments") {
    if (!entry.partyId) return fail("Party select karo.");
    const { data, error } = await supabase
      .from("payments")
      .insert({
        organization_id: orgId,
        date: entry.date,
        party_id: entry.partyId,
        invoice_id: null,
        amount: entry.amount,
        remarks: entry.note || "Daily page se payment mili",
      })
      .select()
      .single();
    if (error || !data) return fail(error?.message ?? "Payment save nahi hui.");
    return { linked_table: "payments", linked_id: (data as { id: string }).id };
  }

  if (postsTo === "vendor_payments") {
    if (!entry.vendorId) return fail("Vendor select karo.");
    // Same guard as the Vendors module: never pay more than the
    // vendor's closing balance (payable).
    const [vendors, invoices, items, allPayments] = await Promise.all([
      getAllVendors(),
      getInvoices(),
      getInvoiceItems(),
      getVendorPayments(),
    ]);
    const vendor = vendors.find((v) => v.id === entry.vendorId);
    if (!vendor) return fail("Vendor nahi mila.");
    const totals =
      vendorTotals(invoices, items, allPayments).get(entry.vendorId) ??
      { cost: 0, paid: 0, records: 0 };
    const closing = vendorClosingBalance(vendor.opening_balance, totals);
    if (entry.amount > closing) {
      return fail(
        standaloneOverpaymentMessage(entry.amount, closing) +
          " Agar is vendor ko pehle se paisay dene hain to vendor ke opening balance mein wo rakam likho.",
      );
    }
    const { data, error } = await supabase
      .from("vendor_payments")
      .insert({
        organization_id: orgId,
        invoice_id: null,
        vendor_id: entry.vendorId,
        amount: entry.amount,
        payment_date: entry.date,
        method: null,
        reference: null,
        note: entry.note || "Daily page se payment",
        status: "active",
      })
      .select()
      .single();
    if (error && isMissingStandalonePaymentSupport(error)) {
      return fail(VENDOR_STANDALONE_NEEDS_SQL);
    }
    if (error || !data) return fail(error?.message ?? "Vendor payment save nahi hui.");
    return { linked_table: "vendor_payments", linked_id: (data as { id: string }).id };
  }

  return { linked_table: null, linked_id: null };
}

/** Reverse the ledger row an entry created: expenses and party
 *  payments are deleted; vendor payments are voided (the
 *  Vendors module rule — history is kept, payable restored). */
async function reverseLedgerRow(
  orgId: string,
  linkedTable: string | null,
  linkedId: string | null,
): Promise<void> {
  if (!linkedTable || !linkedId) return;
  const supabase = await createClient();
  if (linkedTable === "expenses") {
    await supabase.from("expenses").delete().eq("id", linkedId).eq("organization_id", orgId);
  } else if (linkedTable === "payments") {
    await supabase.from("payments").delete().eq("id", linkedId).eq("organization_id", orgId);
  } else if (linkedTable === "vendor_payments") {
    await supabase
      .from("vendor_payments")
      .update({
        status: "voided",
        void_reason: "Daily entry delete/edit ki gayi",
        voided_at: new Date().toISOString(),
      })
      .eq("id", linkedId)
      .eq("organization_id", orgId);
  }
}

export async function addDailyEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const parsed = await parseEntryForm(formData, orgId);
  if ("ok" in parsed) return parsed;

  // Double-submit guard: an identical entry saved seconds ago is
  // returned as-is instead of posting a second ledger row.
  const dupEntry = await findRecentDuplicate("daily_entries", {
    organization_id: orgId,
    entry_type: parsed.type,
    amount: parsed.amount,
    date: parsed.date,
    party_id: parsed.partyId,
    vendor_id: parsed.vendorId,
    employee_name: parsed.employeeName,
    note: parsed.note,
  });
  if (dupEntry) {
    const meta = dailyTypeMeta(parsed.type);
    return done(`Entry save ho gayi: ${meta?.shortLabel ?? parsed.type} ${formatRs(parsed.amount)}.`);
  }

  const posted = await postLedgerRow(orgId, parsed);
  if ("ok" in posted) return posted;

  const supabase = await createClient();
  const { error } = await supabase.from("daily_entries").insert({
    organization_id: orgId,
    date: parsed.date,
    entry_type: parsed.type,
    amount: parsed.amount,
    party_id: parsed.partyId,
    vendor_id: parsed.vendorId,
    employee_name: parsed.employeeName,
    category_id: parsed.categoryId,
    note: parsed.note,
    linked_table: posted.linked_table,
    linked_id: posted.linked_id,
  });
  if (error) {
    // Never leave a ledger row without its daily entry.
    await reverseLedgerRow(orgId, posted.linked_table, posted.linked_id);
    if (isMissingTable(error)) return fail(NEEDS_SQL_MESSAGE);
    return fail(error.message);
  }

  revalidateDailyPages(parsed.partyId, parsed.vendorId);
  const meta = dailyTypeMeta(parsed.type);
  return done(`Entry save ho gayi: ${meta?.shortLabel ?? parsed.type} ${formatRs(parsed.amount)}.`);
}

export async function updateDailyEntryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return fail("Missing entry.");
  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const entries = await getDailyEntries();
  if (entries === null) return fail(NEEDS_SQL_MESSAGE);
  const existing = entries.find((e) => e.id === id);
  if (!existing) return fail("Entry nahi mili.");

  const parsed = await parseEntryForm(formData, orgId);
  if ("ok" in parsed) return parsed;

  // Reverse the old posting, post the new one, then point the
  // daily row at it — one path for every kind of edit.
  await reverseLedgerRow(orgId, existing.linked_table, existing.linked_id);
  const posted = await postLedgerRow(orgId, parsed);
  if ("ok" in posted) {
    // The old posting is already reversed; re-post the original
    // so a failed edit never silently drops the entry's effect.
    const restored = await postLedgerRow(orgId, {
      date: existing.date,
      type: existing.entry_type,
      amount: existing.amount,
      note: existing.note,
      partyId: existing.party_id,
      vendorId: existing.vendor_id,
      employeeName: existing.employee_name,
      categoryId: existing.category_id,
    });
    if (!("ok" in restored)) {
      const supabase = await createClient();
      await supabase
        .from("daily_entries")
        .update({ linked_table: restored.linked_table, linked_id: restored.linked_id })
        .eq("id", id)
        .eq("organization_id", orgId);
    }
    return posted;
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("daily_entries")
    .update({
      date: parsed.date,
      entry_type: parsed.type,
      amount: parsed.amount,
      party_id: parsed.partyId,
      vendor_id: parsed.vendorId,
      employee_name: parsed.employeeName,
      category_id: parsed.categoryId,
      note: parsed.note,
      linked_table: posted.linked_table,
      linked_id: posted.linked_id,
    })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) {
    await reverseLedgerRow(orgId, posted.linked_table, posted.linked_id);
    return fail("Entry update nahi hui. Dobara try karo.");
  }

  revalidateDailyPages(parsed.partyId, parsed.vendorId);
  revalidateDailyPages(existing.party_id, existing.vendor_id);
  return done(`Entry update ho gayi: ${formatRs(parsed.amount)}.`);
}

export async function deleteDailyEntryAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  if (!id) redirect(`/daily?date=${date}`);

  const orgId = await getOrganizationId();
  const entries = await getDailyEntries();
  const existing = entries?.find((e) => e.id === id);
  if (!orgId || !existing) redirect(`/daily?date=${date}`);

  await reverseLedgerRow(orgId, existing.linked_table, existing.linked_id);
  const supabase = await createClient();
  await supabase
    .from("daily_entries")
    .delete()
    .eq("id", id)
    .eq("organization_id", orgId);

  revalidateDailyPages(existing.party_id, existing.vendor_id);
  redirect(
    `/daily?date=${date}&msg=${encodeURIComponent(
      `Entry delete ho gayi (${formatRs(existing.amount)}). Us ka asar har jagah se wapas ho gaya hai.`,
    )}`,
  );
}

export async function setBankBalanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const date = validDate(String(formData.get("date") ?? "").trim());
  const opening = parseAmountInput(String(formData.get("opening_balance") ?? ""));
  if (opening === null) {
    return fail("Bank balance sahi rakam mein likho (0 ya zyada).");
  }
  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { error } = await supabase.from("daily_bank").upsert(
    { organization_id: orgId, date, opening_balance: opening },
    { onConflict: "organization_id,date" },
  );
  if (error) {
    if (isMissingTable(error)) return fail(NEEDS_SQL_MESSAGE);
    return fail(error.message);
  }

  revalidatePath("/daily");
  return done(`${date} ka bank balance ${formatRs(opening)} set ho gaya.`);
}
