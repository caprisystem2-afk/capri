// Backup restore server action (Brief section 7.2, Phase 3).
// Manual restore only — there is no automatic daily backup. The whole
// file is validated BEFORE anything is written, so a bad backup writes
// nothing. On success the organization's data in Supabase is replaced:
// deletes then inserts, in dependency order so foreign keys never
// break. Settings is NOT deleted — it is upserted by organization_id,
// including settings.last_invoice_no, so invoice numbers are never
// reused. Supabase Auth sessions are NOT part of a backup and are left
// alone, so restoring never logs the owner out. Backup rows carry no
// organization_id, so every inserted row is stamped with the caller's
// organization id (from getOrganizationId). All of it runs through the
// normal user client, so RLS scopes every delete and insert to the
// caller's organization.

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationId } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { validateBackup } from "@/lib/backup";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

// Deletes first (children before parents), so no foreign key breaks.
// Vendor payments go first (they reference invoices) and vendors go
// last (invoices reference them). Since backup format v2, vendors
// and vendor_payments are IN the backup and come back on restore;
// a v1 backup restores them as empty (see lib/backup.ts).
const DELETE_ORDER = [
  "vendor_payments",
  "stock_movements",
  "invoice_items",
  "payments",
  "invoices",
  "expenses",
  "products",
  "parties",
  "expense_categories",
  "vendors",
] as const;

// Inserts next (parents before children), so every reference exists.
// Vendors go before invoices (invoices reference them); vendor
// payments go last (they reference invoices and vendors).
const INSERT_ORDER = [
  "expense_categories",
  "products",
  "parties",
  "vendors",
  "invoices",
  "invoice_items",
  "payments",
  "stock_movements",
  "expenses",
  "vendor_payments",
] as const;

export async function restoreBackupAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAuth();
  const file = formData.get("backup");
  if (!file || !(file instanceof File) || file.size === 0) {
    return fail("Choose a backup file first.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return fail("This file is not valid JSON — it cannot be a backup.");
  }

  const checked = validateBackup(parsed);
  if (!checked.ok) return fail(checked.message);

  const organizationId = await getOrganizationId();
  if (!organizationId) {
    return fail("No organization linked to this account. Link your login in Supabase first.");
  }

  // Validation passed for the whole file; only now write anything.
  // The cast is safe: validateBackup checked every table's shape.
  const supabase = await createClient();
  const data = checked.data;

  for (const table of DELETE_ORDER) {
    const { error } = await supabase.from(table).delete().not("id", "is", null);
    if (error) {
      return fail(`Could not restore the backup: clearing ${table} failed (${error.message}).`);
    }
  }

  for (const table of INSERT_ORDER) {
    const rows = data[table] as Record<string, unknown>[];
    if (rows.length === 0) continue;
    const withOrg = rows.map((row) => ({ ...row, organization_id: organizationId }));
    const { error } = await supabase.from(table).insert(withOrg);
    if (error) {
      return fail(`Could not restore the backup: saving ${table} failed (${error.message}).`);
    }
  }

  const settings = data.settings as Record<string, unknown>;
  const { error: settingsError } = await supabase.from("settings").upsert(
    {
      organization_id: organizationId,
      business_name: settings.business_name as string,
      address: typeof settings.address === "string" ? settings.address : "",
      phone: typeof settings.phone === "string" ? settings.phone : "",
      invoice_prefix: settings.invoice_prefix as string,
      last_invoice_no:
        typeof settings.last_invoice_no === "number" ? settings.last_invoice_no : 0,
    },
    { onConflict: "organization_id" },
  );
  if (settingsError) {
    return fail(`Could not restore the backup: saving settings failed (${settingsError.message}).`);
  }

  revalidatePath("/");
  revalidatePath("/stock");
  revalidatePath("/sales");
  revalidatePath("/parties");
  revalidatePath("/vendors");
  revalidatePath("/expenses");
  revalidatePath("/settings");

  const exportedAt =
    typeof parsed === "object" && parsed !== null
      ? String((parsed as Record<string, unknown>).exported_at ?? "")
      : "";
  return done(
    `Backup restored — all data was replaced with the backup${exportedAt ? ` exported on ${exportedAt.slice(0, 10)}` : ""}.`,
  );
}
