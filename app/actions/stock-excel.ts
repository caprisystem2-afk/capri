// Stock Excel import — upload a .xlsx/.xls file to create or
// update products. One bad row never aborts the whole import: bad
// rows are skipped and listed in the result.
// Creates and updates go through the existing product actions
// (addProductAction / updateProductAction), so a new product gets
// exactly the same opening-stock movement the Add Product form
// writes, and an update never touches opening stock or movements.

"use server";

import { revalidatePath } from "next/cache";
import { getOrganizationId, getProducts } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  findMatchingProduct,
  parseImportWorkbook,
  validateImportRows,
  type ImportRowError,
  type ValidatedImportRow,
} from "@/lib/stock-excel";
import {
  addProductAction,
  updateProductAction,
  type ActionState,
} from "./products";

export interface ImportStockResult {
  ok: boolean;
  message: string;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
}

const NO_ORG =
  "No organization linked to this account. Link your login in Supabase first.";

const emptyResult: ImportStockResult = {
  ok: false,
  message: "",
  created: 0,
  updated: 0,
  skipped: 0,
  errors: [],
};

const fail = (message: string): ImportStockResult => ({
  ...emptyResult,
  message,
});

function toCreateForm(row: ValidatedImportRow): FormData {
  const form = new FormData();
  form.set("name", row.name);
  form.set("unit", row.unit);
  form.set("code", row.code);
  form.set("purchase_rate", String(row.purchaseRatePaisa / 100));
  form.set("sale_rate", String(row.saleRatePaisa / 100));
  form.set("opening_stock", String(row.openingStock));
  form.set(
    "low_stock_level",
    row.lowStockLevel === null ? "" : String(row.lowStockLevel),
  );
  return form;
}

function toUpdateForm(row: ValidatedImportRow, id: string): FormData {
  const form = new FormData();
  form.set("id", id);
  form.set("name", row.name);
  form.set("unit", row.unit);
  form.set("purchase_rate", String(row.purchaseRatePaisa / 100));
  form.set("sale_rate", String(row.saleRatePaisa / 100));
  form.set(
    "low_stock_level",
    row.lowStockLevel === null ? "" : String(row.lowStockLevel),
  );
  return form;
}

export async function importStockExcelAction(
  _prev: ImportStockResult,
  formData: FormData,
): Promise<ImportStockResult> {
  await requireAuth();

  const file = formData.get("file");
  if (!(file instanceof File)) return fail("Choose an Excel file to import.");
  if (file.size === 0) return fail("The file is empty.");
  if (!/\.xlsx?$/i.test(file.name)) {
    return fail("Only .xlsx or .xls files can be imported.");
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return fail("The file is over 5 MB. Split it into smaller files.");
  }

  const parsed = parseImportWorkbook(await file.arrayBuffer());
  if (parsed.headerError) return fail(parsed.headerError);
  if (parsed.rows.length === 0) {
    return fail("The file has no product rows under the headings.");
  }
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    return fail(
      `The file has ${parsed.rows.length} product rows — at most ${MAX_IMPORT_ROWS} per import. Split it into smaller files.`,
    );
  }

  const { valid, errors } = validateImportRows(parsed.rows);

  const orgId = await getOrganizationId();
  if (!orgId) return fail(NO_ORG);

  // Products this import can match against. It goes stale as rows
  // are created/updated, so it is re-read only when a row matches
  // nothing and something changed since the last read.
  let products = await getProducts();
  let dirty = false;
  let created = 0;
  let updated = 0;
  const noChange: ActionState = { ok: false, message: "" };

  for (const row of valid) {
    let match = findMatchingProduct(row.code, row.name, products);
    if (!match && dirty) {
      products = await getProducts();
      dirty = false;
      match = findMatchingProduct(row.code, row.name, products);
    }

    const result = match
      ? await updateProductAction(noChange, toUpdateForm(row, match.id))
      : await addProductAction(noChange, toCreateForm(row));
    if (!result.ok) {
      errors.push({ row: row.rowNumber, reason: result.message });
      continue;
    }
    if (match) updated++;
    else created++;
    dirty = true;
  }

  const skipped = errors.length;
  if (created > 0 || updated > 0) {
    revalidatePath("/stock");
    revalidatePath("/");
  }
  return {
    ok: true,
    message:
      `Import finished: ${created} created, ${updated} updated, ` +
      `${skipped} skipped.`,
    created,
    updated,
    skipped,
    errors,
  };
}
