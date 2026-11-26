// Print button for report pages: window.print() with the A4 print CSS
// in app/globals.css (sidebar, top bar, forms and buttons hidden).
// The button itself is hidden on the printed page too.

"use client";

export function PrintButton({ label = "Print Report" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532d] print:hidden"
    >
      {label}
    </button>
  );
}
