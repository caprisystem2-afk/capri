// Backup restore server action (Brief section 7.2, Phase 3).
// Manual restore only — there is no automatic daily backup in this
// local-first build. The whole file is validated BEFORE anything is
// written, so a bad backup writes nothing. On success every data file
// is replaced (each write is atomic: temp file + rename, see
// lib/store.ts). Sessions are NOT part of a backup and are left alone,
// so restoring never logs the admin out. settings.last_invoice_no is
// restored with the settings file, so invoice numbers are never reused.

"use server";

import { revalidatePath } from "next/cache";
import { writeTable } from "@/lib/store";
import { requireAuth } from "@/lib/auth";
import { BACKUP_TABLES, validateBackup } from "@/lib/backup";
import type { ActionState } from "./products";

const fail = (message: string): ActionState => ({ ok: false, message });
const done = (message: string): ActionState => ({ ok: true, message });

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

  // Validation passed for the whole file; only now write anything.
  // The cast is safe: validateBackup checked every table's shape.
  for (const table of BACKUP_TABLES) {
    await writeTable(table, checked.data[table] as never);
  }

  revalidatePath("/");
  revalidatePath("/stock");
  revalidatePath("/sales");
  revalidatePath("/parties");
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
