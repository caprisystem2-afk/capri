// Server-side duplicate guard for entry creation.
//
// Even with the button disabled, a double dispatch can slip
// through (two tabs, a retried request, a very fast double
// click before React re-renders). Before inserting, create
// actions check whether an identical row was created in the
// last few seconds; if so they return that row's success
// instead of inserting a second copy. The window is short
// (10s) so a genuine identical entry typed later still saves.

import "server-only";
import { createClient } from "./supabase/server";

/**
 * Find a row in `table` matching every field in `match` that was
 * created within the last `seconds`. Returns its id (and any
 * extra columns requested), or null when there is no duplicate.
 */
export async function findRecentDuplicate(
  table: string,
  match: Record<string, string | number | null>,
  seconds = 10,
  extraColumns = "",
): Promise<Record<string, unknown> | null> {
  const supabase = await createClient();
  const since = new Date(Date.now() - seconds * 1000).toISOString();
  let query = supabase
    .from(table)
    .select(`id${extraColumns ? `, ${extraColumns}` : ""}`)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  for (const [col, val] of Object.entries(match)) {
    query = val === null ? query.is(col, null) : query.eq(col, val);
  }
  const { data, error } = await query;
  if (error || !data || data.length === 0) return null;
  return data[0] as unknown as Record<string, unknown>;
}
