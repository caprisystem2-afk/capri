// Stock Excel export + import — pure logic only (no DB, no request
// code), so it is unit-testable without Supabase. There are no money
// columns any more: products carry no rates, so the file holds code,
// name, unit, quantities and the low-stock level only.

import * as XLSX from "xlsx";
import { parseQtyInput } from "./money";
import type { Product } from "./types";

/** The one sheet in every stock export / import file. */
export const STOCK_EXCEL_SHEET_NAME = "Products";

/** Column headings, in order. The export IS the import template. */
export const STOCK_EXCEL_HEADERS = [
  "Code",
  "Name",
  "Unit",
  "Available Qty",
  "Opening Stock",
  "Low Stock Level",
] as const;

/**
 * Headings of files exported before the rate columns were removed.
 * Import still accepts them: the Purchase / Sale Rate columns are
 * ignored, never read and never written.
 */
export const LEGACY_STOCK_EXCEL_HEADERS = [
  "Code",
  "Name",
  "Unit",
  "Purchase Rate (Rs)",
  "Sale Rate (Rs)",
  "Available Qty",
  "Opening Stock",
  "Low Stock Level",
] as const;

/** Largest file the import accepts (the modal says so too). */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

/** Most data rows (not counting the header) one import accepts. */
export const MAX_IMPORT_ROWS = 1000;

// ---- Export ----

/**
 * Export rows as an array of arrays: the header row first, then one
 * row per product. Quantities are numbers; Available Qty comes from
 * the same stock map the Stock page uses. Products carry no rates
 * any more, so there are no rate columns.
 */
export function buildExportRows(
  products: Product[],
  stockMap: Map<string, number>,
): unknown[][] {
  const rows: unknown[][] = [[...STOCK_EXCEL_HEADERS]];
  for (const p of products) {
    rows.push([
      p.code,
      p.name,
      p.unit,
      stockMap.get(p.id) ?? 0,
      p.opening_stock,
      p.low_stock_level ?? null,
    ]);
  }
  return rows;
}

/** A ready-to-write workbook with the single "Products" sheet. */
export function buildExportWorkbook(
  products: Product[],
  stockMap: Map<string, number>,
): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(buildExportRows(products, stockMap));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, STOCK_EXCEL_SHEET_NAME);
  return workbook;
}

// ---- Import: parsing ----

/** One non-empty data row, with its Excel row number (header is 1). */
export interface RawImportRow {
  /** Excel row number, so errors point at the right row. */
  rowNumber: number;
  /** Cell values in STOCK_EXCEL_HEADERS order (6 columns). Old
   *  files are normalised to this order on parse (rate columns
   *  dropped); extra columns ignored. */
  values: unknown[];
}

export interface ParsedImportFile {
  rows: RawImportRow[];
  /** Set when the file has no usable header row; nothing is imported. */
  headerError: string | null;
}

const EXPECTED_HEADER = "The first row must be the column headings: " +
  STOCK_EXCEL_HEADERS.join(", ") + "." +
  " (Files exported before the rate columns were removed are still accepted.)";

function headerMatches(header: string[], expected: readonly string[]): boolean {
  return (
    header.length === expected.length &&
    expected.every((h, i) => header[i] === h.toLowerCase())
  );
}

/**
 * Read the first sheet of an .xlsx/.xls file into raw rows.
 * Fully empty rows are ignored; every other row keeps its Excel row
 * number so errors can name it. Both the current headings and the
 * old headings (with Purchase / Sale Rate columns) are accepted;
 * old rows are normalised to the current column order, rates dropped.
 */
export function parseImportWorkbook(
  data: ArrayBuffer | Uint8Array,
): ParsedImportFile {
  const workbook = XLSX.read(data, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) return { rows: [], headerError: "The file has no sheets." };

  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    blankrows: true,
  });
  if (aoa.length === 0) {
    return { rows: [], headerError: "The file is empty. " + EXPECTED_HEADER };
  }

  const headerCells = aoa[0].map((cell) => cellToString(cell).trim().toLowerCase());
  // Legacy first: its first six cells never match the current
  // headings (position 3 is a rate column there). Extra columns
  // past the headings are ignored, as before.
  const isLegacy = headerMatches(
    headerCells.slice(0, LEGACY_STOCK_EXCEL_HEADERS.length),
    LEGACY_STOCK_EXCEL_HEADERS,
  );
  const isCurrent =
    !isLegacy &&
    headerMatches(
      headerCells.slice(0, STOCK_EXCEL_HEADERS.length),
      STOCK_EXCEL_HEADERS,
    );
  if (!isCurrent && !isLegacy) return { rows: [], headerError: EXPECTED_HEADER };

  const rows: RawImportRow[] = [];
  for (let i = 1; i < aoa.length; i++) {
    // Legacy rows: drop the two rate columns (positions 3 and 4)
    // so every row below is in current column order.
    const values = isLegacy
      ? [aoa[i][0], aoa[i][1], aoa[i][2], aoa[i][5], aoa[i][6], aoa[i][7]]
      : aoa[i].slice(0, STOCK_EXCEL_HEADERS.length);
    if (values.every((v) => v === null || v === undefined || String(v).trim() === "")) {
      continue;
    }
    rows.push({ rowNumber: i + 1, values });
  }
  return { rows, headerError: null };
}

// ---- Import: validation ----

/** One row, validated and normalised, ready to create or update. */
export interface ValidatedImportRow {
  rowNumber: number;
  code: string;
  name: string;
  unit: string;
  openingStock: number;
  lowStockLevel: number | null;
}

export interface ImportRowError {
  row: number;
  reason: string;
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === "";
}

/**
 * Validate one row. Column order follows the export:
 * Code, Name, Unit, Available Qty (ignored on import — stock is
 * never typed over), Opening Stock, Low Stock Level.
 * A blank opening stock means 0, a blank low-stock level means
 * "no level". Returns the error instead of throwing, so one bad
 * row never aborts the whole import.
 */
export function validateImportRow(
  raw: RawImportRow,
): { row: ValidatedImportRow } | { error: ImportRowError } {
  const fail = (reason: string): { error: ImportRowError } => ({
    error: { row: raw.rowNumber, reason },
  });
  const [codeCell, nameCell, unitCell, , openingCell, lowCell] =
    raw.values;

  const code = cellToString(codeCell).trim();
  const name = cellToString(nameCell).trim();
  const unit = cellToString(unitCell).trim();
  if (!name) return fail("Name is required.");
  if (!unit) return fail("Unit is required.");

  const openingStock = isBlank(openingCell)
    ? 0
    : parseQtyInput(openingCell as string | number);
  if (openingStock === null) {
    return fail("Opening stock must be a number, 0 or more.");
  }
  // Blank means "no level" (null), which is valid — so an invalid
  // number is detected by re-checking blankness, not by null alone.
  const lowStockLevel = isBlank(lowCell)
    ? null
    : parseQtyInput(lowCell as string | number);
  if (!isBlank(lowCell) && lowStockLevel === null) {
    return fail("Low stock level must be a number, 0 or more, or blank.");
  }

  return {
    row: {
      rowNumber: raw.rowNumber,
      code,
      name,
      unit,
      openingStock,
      lowStockLevel,
    },
  };
}

/** Validate every parsed row; bad rows come back as errors, good ones as rows. */
export function validateImportRows(rawRows: RawImportRow[]): {
  valid: ValidatedImportRow[];
  errors: ImportRowError[];
} {
  const valid: ValidatedImportRow[] = [];
  const errors: ImportRowError[] = [];
  for (const raw of rawRows) {
    const result = validateImportRow(raw);
    if ("error" in result) errors.push(result.error);
    else valid.push(result.row);
  }
  return { valid, errors };
}

/**
 * Build the import result from the apply counts. A file where every
 * row failed is a failed import, not a success — even though the
 * file itself parsed fine. A file with no bad rows at all (including
 * one where nothing was applied because there was nothing to apply)
 * is still a success.
 */
export function buildImportResult(
  created: number,
  updated: number,
  errors: ImportRowError[],
): {
  ok: boolean;
  message: string;
  created: number;
  updated: number;
  skipped: number;
  errors: ImportRowError[];
} {
  const skipped = errors.length;
  if (created === 0 && updated === 0 && skipped > 0) {
    return {
      ok: false,
      message:
        `Nothing imported — all ${skipped} ${skipped === 1 ? "row" : "rows"} ` +
        "had errors. Fix them and try again.",
      created,
      updated,
      skipped,
      errors,
    };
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

// ---- Import: matching ----

/**
 * Matching rule: a row matches an existing product by Code when the
 * code is non-empty (exact, trimmed); otherwise by exact product
 * name, case-insensitive. A matched row updates master data only —
 * never opening stock, never movements.
 */
export function findMatchingProduct(
  code: string,
  name: string,
  products: Product[],
): Product | undefined {
  if (code !== "") {
    return products.find((p) => p.code === code);
  }
  const wanted = name.toLowerCase();
  return products.find((p) => p.name.toLowerCase() === wanted);
}
