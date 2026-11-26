// Party server actions (Brief section 3, module 04).
// A party with bills or payments can never be deleted — it is
// deactivated instead, so history keeps its name. Parties with no
// history at all may be deleted outright.

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { appendRow, readTable, updateRow, writeTable } from "@/lib/store";
import { parseAmountInput } from "@/lib/money";
import { requireAuth } from "@/lib/auth";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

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

  await appendRow("parties", {
    name: f.name,
    phone: f.phone,
    address: f.address,
    opening_balance: f.openingBalance,
    city: f.city,
    notes: f.notes,
    is_active: true,
  });

  revalidatePath("/parties");
  revalidatePath("/sales/new");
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
  const party = await appendRow("parties", {
    name: f.name,
    phone: f.phone,
    address: f.address,
    opening_balance: f.openingBalance,
    city: f.city,
    notes: f.notes,
    is_active: true,
  });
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

  const updated = await updateRow("parties", id, {
    name: f.name,
    phone: f.phone,
    address: f.address,
    opening_balance: f.openingBalance,
    city: f.city,
    notes: f.notes,
  });
  if (!updated) return fail("Party not found.");

  revalidatePath("/parties");
  revalidatePath(`/parties/${id}`);
  revalidatePath("/sales/new");
  return done(`Party "${f.name}" updated.`);
}

export async function deletePartyAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/parties");

  const [parties, invoices, payments] = await Promise.all([
    readTable("parties"),
    readTable("invoices"),
    readTable("payments"),
  ]);
  const party = parties.find((p) => p.id === id);
  if (!party) redirect("/parties");

  const hasHistory =
    invoices.some((i) => i.party_id === id) || payments.some((p) => p.party_id === id);
  if (hasHistory) {
    // Cannot delete — deactivate instead, and say so plainly.
    await updateRow("parties", id, { is_active: false });
    redirect(
      `/parties?msg=${encodeURIComponent(
        `Party "${party.name}" has bills or payments, so it cannot be deleted. It was deactivated instead — its bills, payments and ledger stay as they are.`,
      )}`,
    );
  }

  await writeTable(
    "parties",
    parties.filter((p) => p.id !== id),
  );
  redirect(`/parties?msg=${encodeURIComponent(`Party "${party.name}" deleted.`)}`);
}

export async function reactivatePartyAction(formData: FormData): Promise<void> {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await updateRow("parties", id, { is_active: true });
  revalidatePath("/parties");
  revalidatePath(`/parties/${id}`);
}
