// Settings (Brief section 5): business name, address and phone used
// on printed bills, and the invoice prefix used in new bill numbers.
// Backup & restore (Brief section 7.2) lives here too: manual download
// of one JSON backup file, and restore from a previously downloaded
// backup. There is no automatic daily backup in this build.

import { getSettings } from "@/lib/db";
import { RestoreBackupForm, SettingsForm } from "./forms";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-black">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default async function SettingsPage() {
  const settings = await getSettings();

  return (
    <div>
      <h1 className="text-2xl font-bold text-black">Settings</h1>

      <Section title="Business Settings">
        <SettingsForm settings={settings} />
        {settings.last_invoice_no !== undefined && (
          <p className="mt-3 text-xs text-gray-500">
            Highest bill number issued so far: {settings.invoice_prefix}-
            {String(settings.last_invoice_no).padStart(4, "0")} (kept so bill numbers are never
            reused, even if a bill is deleted).
          </p>
        )}
      </Section>

      <Section title="Backup & Restore">
        <h3 className="mt-3 text-sm font-bold text-black">Download Backup</h3>
        <p className="mt-1 text-sm text-gray-700">
          Downloads one JSON file with all your data — products, stock, parties, bills, payments,
          expenses and settings.
        </p>
        <p className="mt-3">
          <a
            href="/api/backup"
            className="rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629]"
          >
            Download Backup
          </a>
        </p>

        <h3 className="mt-3 text-sm font-bold text-black">Restore Backup</h3>
        <p className="mt-1 text-sm text-gray-700">
          Replaces all current data with the data in a backup file downloaded from this app.
        </p>
        <RestoreBackupForm />
        <p className="mt-3 text-xs text-gray-500">
          Backup is manual only in this version: download a backup whenever you want a copy of
          your data. There is no automatic daily backup.
        </p>
      </Section>
    </div>
  );
}
