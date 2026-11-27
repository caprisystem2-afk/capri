// Shared header for the six report pages: title, what the report
// covers (date range / filter), a back link and the Print button.

import Link from "next/link";
import { PrintButton } from "./print-button";

export function ReportHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-black">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
        <p className="mt-1 text-sm print:hidden">
          <Link href="/reports" className="text-[#0061bf] underline">
            ← All reports
          </Link>
        </p>
      </div>
      <PrintButton />
    </div>
  );
}

/** Shared filter-form styling: same plain inputs as the other pages. */
export const filterFormClass = "mt-4 flex flex-wrap items-end gap-2 print:hidden";
export const filterLabelClass = "flex flex-col gap-1 text-sm font-semibold text-black";
export const filterInputClass = "rounded border border-gray-300 px-3 py-2 text-sm text-black";
export const filterButtonClass =
  "rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black hover:bg-gray-100";
