// Party server actions (Brief section 3, module 04).
// A party with bills or payments can never be deleted — it is
// deactivated instead, so history keeps its name. Parties with no
// history at all may be deleted outright.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationId } from "@/lib/db";
import { parseAmountInput } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import { findRecentDuplicate } from "@/lib/dedupe";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

const NO_ORG = "No organization linked to this account. Link your login in Supabase first.";

function partyFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    notes: String(formData.get("notes") ?? "").trim(),
    openingBalance: parseAmountInput(String(formData.get("opening_balance") ?? "")),
  };
}

export async function addPartyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const f = partyFields(formData);
  if (!f.name) return fail("Party name is required.");
  if (f.openingBalance === null) {
    return fail("Opening balance must be a valid amount (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const dupParty = await findRecentDuplicate("parties", {
    organization_id: orgId,
    name: f.name,
    phone: f.phone,
    opening_balance: f.openingBalance,
  });
  if (dupParty) return done(`Party "${f.name}" saved.`);

  const supabase = await createClient();
  const { error } = await supabase.from("parties").insert({
    organization_id: orgId,
    name: f.name,
    phone: f.phone,
    address: f.address,
    opening_balance: f.openingBalance,
    city: f.city,
    notes: f.notes,
    is_active: true,
  });
  if (error) return fail(error.message);

  revalidatePath("/parties");
  revalidatePath("/sales");
  return done(`Party "${f.name}" saved.`);
}

/** Quick "add new party" from the New Bill screen. Returns the new id
 *  so the form can select the party right away. */
export async function quickAddPartyAction(
  formData: FormData,
): Promise<{ ok: boolean; message: string; partyId: string | null }> {
  await requireAuth();
  const f = partyFields(formData);
  if (!f.name) return { ok: false, message: "Party name is required.", partyId: null };
  if (f.openingBalance === null) {
    return { ok: false, message: "Opening balance must be a valid amount (0 or more).", partyId: null };
  }
  const orgId = await getOrganizationId();
  if (!orgId) return { ok: false, message: NO_ORG, partyId: null };
  const dupQuick = await findRecentDuplicate("parties", {
    organization_id: orgId,
    name: f.name,
    phone: f.phone,
    opening_balance: f.openingBalance,
  });
  if (dupQuick) {
    return { ok: true, message: `Party "${f.name}" added.`, partyId: String(dupQuick.id) };
  }
  const supabase = await createClient();
  const { data: party, error } = await supabase
    .from("parties")
    .insert({
      organization_id: orgId,
      name: f.name,
      phone: f.phone,
      address: f.address,
      opening_balance: f.openingBalance,
      city: f.city,
      notes: f.notes,
      is_active: true,
    })
    .select()
    .single();
  if (error || !party) {
    return { ok: false, message: error?.message ?? "Party could not be saved.", partyId: null };
  }
  revalidatePath("/parties");
  return { ok: true, message: `Party "${f.name}" added.`, partyId: party.id };
}

export async function updatePartyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const f = partyFields(formData);
  if (!id) return fail("Missing party.");
  if (!f.name) return fail("Party name is required.");
  if (f.openingBalance === null) {
    return fail("Opening balance must be a valid amount (0 or more).");
  }

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("parties")
    .update({
      name: f.name,
      phone: f.phone,
      address: f.address,
      opening_balance: f.openingBalance,
      city: f.city,
      notes: f.notes,
    })
    .eq("id", id)
    .eq("organization_id", orgId)
    .select()
    .single();
  if (error || !updated) return fail("Party not found.");

  revalidatePath("/parties");
  revalidatePath(`/parties/${id}`);
  revalidatePath("/sales");
  return done(`Party "${f.name}" updated.`);
}

export async function deletePartyAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/parties");

  const supabase = await createClient();
  const { data: party } = await supabase
    .from("parties")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  if (!party) redirect("/parties");

  const [{ count: invoiceCount }, { count: paymentCount }] = await Promise.all([
    supabase.from("invoices").select("id", { count: "exact", head: true }).eq("party_id", id),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("party_id", id),
  ]);
  const hasHistory = (invoiceCount ?? 0) > 0 || (paymentCount ?? 0) > 0;
  if (hasHistory) {
    // Cannot delete — deactivate instead, and say so plainly.
    const orgId = await getOrganizationId();
    if (orgId) {
      await supabase
        .from("parties")
        .update({ is_active: false })
        .eq("id", id)
        .eq("organization_id", orgId);
    }
    redirect(
      `/parties?msg=${encodeURIComponent(
        `Party "${party.name}" has bills or payments, so it cannot be deleted. It was deactivated instead — its bills, payments and ledger stay as they are.`,
      )}`,
    );
  }

  await supabase.from("parties").delete().eq("id", id);
  redirect(`/parties?msg=${encodeURIComponent(`Party "${party.name}" deleted.`)}`);
}

export async function reactivatePartyAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const orgId = await getOrganizationId();
  if (!orgId) return;
  const supabase = await createClient();
  await supabase
    .from("parties")
    .update({ is_active: true })
    .eq("id", id)
    .eq("organization_id", orgId);
  revalidatePath("/parties");
  revalidatePath(`/parties/${id}`);
}
