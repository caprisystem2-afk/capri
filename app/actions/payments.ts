// Receive Payment server actions (Brief section 3, module 04).
// A standalone payment is ONE row in payments with invoice_id null.
// It reduces the party balance and appears in the Party Ledger
// automatically, because the ledger is derived from invoices + payments
// (lib/calc.ts partyLedger). Over-payment is allowed: the balance goes
// negative and is shown as a credit (Brief section 10, Q7).
// A bill-linked payment can ONLY be removed by deleting the whole bill
// (Phase 2 behaviour) — deleting it here is refused.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getInvoices, getOrganizationId, getParties, getPayments } from "@/lib/db";
import { formatRs, parseAmountInput, todayISO } from "@/lib/money";
import { partyBalance } from "@/lib/calc";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

function validDate(raw: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO();
}

export async function receivePaymentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const partyId = String(formData.get("party_id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const remarks = String(formData.get("remarks") ?? "").trim();
  // Standalone payments have no invoice; the field is only honoured if
  // a real invoice of this party is named (defensive — the UI never sends it).
  const invoiceIdRaw = String(formData.get("invoice_id") ?? "").trim();
  const invoiceId = invoiceIdRaw === "" ? null : invoiceIdRaw;

  if (!partyId) return fail("Select a party first.");
  const parties = await getParties();
  const party = parties.find((p) => p.id === partyId && p.is_active);
  if (!party) return fail("Party not found or deactivated.");
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }
  if (invoiceId) {
    const invoices = await getInvoices();
    const invoice = invoices.find((i) => i.id === invoiceId && i.party_id === partyId);
    if (!invoice) return fail("Linked bill not found for this party.");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupPay = await findRecentDuplicate("payments", {
    organization_id: orgId,
    party_id: partyId,
    amount,
    date,
    invoice_id: invoiceId,
    remarks,
  });
  if (dupPay) {
    const balance = await partyBalance(partyId);
    const balanceNote =
      balance < 0
        ? ` Credit ${formatRs(-balance)}.`
        : ` Remaining balance ${formatRs(balance)}.`;
    return done(
      `Payment of ${formatRs(amount)} received from "${party.name}".${balanceNote}`,
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.from("payments").insert({
    organization_id: orgId,
    date,
    party_id: partyId,
    invoice_id: invoiceId,
    amount,
    remarks,
  });
  if (error) return fail(error.message);

  const balance = await partyBalance(partyId);
  revalidatePath(`/parties/${partyId}`);
  revalidatePath("/parties");
  revalidatePath("/");

  const balanceNote =
    balance < 0
      ? ` Credit ${formatRs(-balance)}.`
      : ` Remaining balance ${formatRs(balance)}.`;
  return done(
    `Payment of ${formatRs(amount)} received from "${party.name}".${balanceNote}`,
  );
}

/**
 * Delete a STANDALONE payment only (invoice_id null). A payment linked
 * to a bill is refused here — delete the whole bill instead, which
 * reverses the stock and the payment together.
 */
export async function deletePaymentAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/parties");

  const payments = await getPayments();
  const payment = payments.find((p) => p.id === id);
  if (!payment) redirect("/parties");

  if (payment.invoice_id) {
    const invoices = await getInvoices();
    const invoice = invoices.find((i) => i.id === payment.invoice_id);
    redirect(
      `/parties/${payment.party_id}?msg=${encodeURIComponent(
        `This payment is linked to Bill ${invoice?.invoice_no ?? ""} and cannot be deleted on its own. Delete the whole bill to remove it.`,
      )}`,
    );
  }

  const supabase = await createClient();
  await supabase.from("payments").delete().eq("id", id);
  redirect(
    `/parties/${payment.party_id}?msg=${encodeURIComponent(
      `Payment of ${formatRs(payment.amount)} deleted. The party balance was restored.`,
    )}`,
  );
}

/**
 * Edit a STANDALONE payment (amount, date, remarks). The party
 * balance and ledger are derived, so they follow automatically.
 * A bill-linked payment is edited through Edit Bill (its paid
 * amount), keeping bill, payment and stock in step.
 */
export async function updatePaymentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const date = validDate(String(formData.get("date") ?? "").trim());
  const amount = parseAmountInput(String(formData.get("amount") ?? ""));
  const remarks = String(formData.get("remarks") ?? "").trim();
  if (!id) return fail("Missing payment.");

  const payments = await getPayments();
  const payment = payments.find((p) => p.id === id);
  if (!payment) return fail("Payment not found.");
  if (payment.invoice_id) {
    return fail(
      "This payment is linked to a bill. Edit the bill's paid amount instead (Edit Bill on the bill).",
    );
  }
  if (amount === null || amount <= 0) {
    return fail("Amount must be a number more than 0.");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { error } = await supabase
    .from("payments")
    .update({ date, amount, remarks })
    .eq("id", id)
    .eq("organization_id", orgId);
  if (error) return fail(error.message);

  const balance = await partyBalance(payment.party_id);
  revalidatePath(`/parties/${payment.party_id}`);
  revalidatePath("/parties");
  revalidatePath("/");
  const balanceNote =
    balance < 0
      ? ` Credit ${formatRs(-balance)}.`
      : ` Remaining balance ${formatRs(balance)}.`;
  return done(`Payment updated to ${formatRs(amount)}.${balanceNote}`);
}
