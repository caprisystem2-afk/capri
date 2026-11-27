// Small client buttons for the invoice view: Print (window.print with
// the A4 print CSS) and Delete (confirm first — deleting reverses the
// stock and the linked payment).

"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629]"
    >
      Print Bill
    </button>
  );
}

export function DeleteBillButton({ invoiceNo }: { invoiceNo: string }) {
  return (
    <button
      type="submit"
      onClick={(e) => {
        if (
          !window.confirm(
            `Delete bill ${invoiceNo}? The sold stock will be returned and the payment received on this bill will be removed. This cannot be undone.`,
          )
        ) {
          e.preventDefault();
        }
      }}
      className="rounded border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
    >
      Delete Bill
    </button>
  );
}
