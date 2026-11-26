// Local JSON file store — no database, no Supabase (Brief section 8, Phase 1).
// One JSON file per table under data/. Writes are atomic: write to a temp
// file in the same directory, then rename over the real file, so a crash
// mid-write can never leave a half-written table behind.

import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { TableData, TableName } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

function filePath(table: TableName): string {
  return path.join(DATA_DIR, `${table}.json`);
}

/** Read a whole table. Missing files read as empty (or defaults for settings). */
export async function readTable<K extends TableName>(table: K): Promise<TableData[K]> {
  try {
    const raw = await fs.readFile(filePath(table), "utf-8");
    return JSON.parse(raw) as TableData[K];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      // settings is a single object, everything else is an array.
      if (table === "settings") {
        return {
          business_name: "My Trading Business",
          address: "",
          phone: "",
          invoice_prefix: "INV",
        } as TableData[K];
      }
      return [] as unknown as TableData[K];
    }
    throw err;
  }
}

/** Atomic write of a whole table: temp file + rename. */
export async function writeTable<K extends TableName>(table: K, data: TableData[K]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = path.join(DATA_DIR, `.${table}.json.tmp-${process.pid}-${Date.now()}`);
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
  await fs.rename(tmp, filePath(table));
}

/** Append one row to an array table and return it. */
export async function appendRow<K extends Exclude<TableName, "settings">>(
  table: K,
  row: Omit<TableData[K] extends (infer U)[] ? U : never, "id" | "created_at"> & { id?: string },
): Promise<TableData[K] extends (infer U)[] ? U : never> {
  const rows = (await readTable(table)) as unknown as Record<string, unknown>[];
  const full = {
    ...row,
    id: (row as { id?: string }).id ?? randomUUID(),
    created_at: new Date().toISOString(),
  };
  rows.push(full);
  await writeTable(table, rows as unknown as TableData[K]);
  return full as TableData[K] extends (infer U)[] ? U : never;
}

/** Replace one row (matched by id) in an array table. Returns the updated row or null. */
export async function updateRow<K extends Exclude<TableName, "settings">>(
  table: K,
  id: string,
  patch: Partial<Omit<TableData[K] extends (infer U)[] ? U : never, "id" | "created_at">>,
): Promise<(TableData[K] extends (infer U)[] ? U : never) | null> {
  const rows = (await readTable(table)) as unknown as Record<string, unknown>[];
  const idx = rows.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  rows[idx] = { ...rows[idx], ...patch };
  await writeTable(table, rows as unknown as TableData[K]);
  return rows[idx] as TableData[K] extends (infer U)[] ? U : never;
}

/** Read the single settings object. */
export async function readSettings(): Promise<TableData["settings"]> {
  return readTable("settings");
}

/** Replace the single settings object. */
export async function writeSettings(settings: TableData["settings"]): Promise<void> {
  await writeTable("settings", settings);
}

/** New UUID for ids. */
export function newId(): string {
  return randomUUID();
}
