// Manual backup / restore format (Brief section 7.2, Phase 3).
// A backup is ONE JSON file with every data table, a format marker, a
// version and an export date. Sessions are NOT backed up — restoring
// must never log the admin out or overwrite live login sessions.
// This module is pure (no imports) so the format check can be tested
// on its own: validateBackup() rejects anything that is not one of our
// exports, and a rejected file writes nothing.
// Version 2 adds the vendors and vendor_payments tables. Version 1
// backups (without those tables) still restore: the missing vendor
// tables are treated as empty, never a failure.

export const BACKUP_FORMAT = "trading-stock-backup";
export const BACKUP_VERSION = 2;
/** Oldest backup version this app still restores. */
export const BACKUP_VERSION_MIN = 1;

/** The eleven tables in a backup, in export order. */
export const BACKUP_TABLES = [
  "products",
  "stock_movements",
  "parties",
  "invoices",
  "invoice_items",
  "payments",
  "expense_categories",
  "expenses",
  "vendors",
  "vendor_payments",
  "settings",
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];

/** The ten array tables; settings is a single object. */
const ARRAY_TABLES: readonly string[] = BACKUP_TABLES.filter((t) => t !== "settings");

/** Tables that exist only since version 2. A v1 backup has none of
 *  them, and that is fine — they restore as empty. */
const V2_TABLES: readonly string[] = ["vendors", "vendor_payments"];

/** Tables every backup version must carry. */
const REQUIRED_TABLES: readonly string[] = BACKUP_TABLES.filter(
  (t) => !V2_TABLES.includes(t),
);

export interface BackupFile {
  format: string;
  version: number;
  exported_at: string;
  data: Record<BackupTableName, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Check a parsed JSON value is one of our backup exports.
 * Returns the backup data on success, or a plain-English reason why
 * the file was rejected. Never throws.
 */
export function validateBackup(
  value: unknown,
): { ok: true; data: Record<BackupTableName, unknown> } | { ok: false; message: string } {
  if (!isRecord(value)) {
    return { ok: false, message: "This file is not a backup: it is not a JSON object." };
  }
  if (value.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      message: "This file is not a Trading & Stock backup (missing or wrong format marker).",
    };
  }
  if (value.version !== BACKUP_VERSION && value.version !== BACKUP_VERSION_MIN) {
    return {
      ok: false,
      message: `This backup is version ${String(value.version)}; this app only restores versions ${BACKUP_VERSION_MIN}–${BACKUP_VERSION} backups.`,
    };
  }
  if (!isRecord(value.data)) {
    return { ok: false, message: "This backup has no data in it." };
  }
  const data = value.data as Record<string, unknown>;
  for (const table of REQUIRED_TABLES) {
    if (!(table in data)) {
      return { ok: false, message: `This backup is missing the "${table}" table.` };
    }
  }
  // Vendor tables are new in v2: a v1 backup has none, and that
  // restores as empty — never a failure. When present (v2), they
  // must be proper row lists like every other table.
  for (const table of V2_TABLES) {
    if (!(table in data)) {
      data[table] = [];
    }
  }
  for (const table of ARRAY_TABLES) {
    const rows = data[table];
    if (!Array.isArray(rows)) {
      return { ok: false, message: `This backup's "${table}" table is not a list.` };
    }
    for (const row of rows) {
      if (!isRecord(row) || typeof row.id !== "string" || row.id === "") {
        return {
          ok: false,
          message: `This backup's "${table}" table has a row without an id.`,
        };
      }
    }
  }
  const settings = data.settings;
  if (
    !isRecord(settings) ||
    typeof settings.business_name !== "string" ||
    typeof settings.invoice_prefix !== "string" ||
    settings.invoice_prefix === ""
  ) {
    return { ok: false, message: "This backup's settings are incomplete." };
  }
  return { ok: true, data: data as Record<BackupTableName, unknown> };
}
