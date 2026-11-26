// Manual backup download (Brief section 7.2, Phase 3).
// GET /api/backup returns ONE JSON file with every data table, the
// backup format version and the export date. Signed-in admin only.
// There is no automatic daily backup in this local-first build — the
// user downloads a backup from Settings whenever they want one.

import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { readTable } from "@/lib/store";
import { todayISO } from "@/lib/money";
import { BACKUP_FORMAT, BACKUP_TABLES, BACKUP_VERSION } from "@/lib/backup";

export async function GET(): Promise<NextResponse> {
  if (!(await isLoggedIn())) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const data: Record<string, unknown> = {};
  for (const table of BACKUP_TABLES) {
    data[table] = await readTable(table);
  }

  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: new Date().toISOString(),
    data,
  };

  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="trading-stock-backup-${todayISO()}.json"`,
    },
  });
}
