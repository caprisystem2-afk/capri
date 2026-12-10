// Shared form + button styles. These are the exact class values the
// form files used to copy-paste between themselves, in one place.
// Buttons come in exactly three styles (primary green, secondary
// white/border, danger red), each in a standard and a small size.

export const inputCls =
  "min-w-0 rounded border border-gray-300 px-3 py-2 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]";

export const labelCls = "flex min-w-0 flex-col gap-1 text-sm font-semibold text-black";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]";

export const btnPrimary =
  `rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629] disabled:opacity-60 ${focusRing}`;

export const btnPrimarySm =
  `rounded bg-[#023f30] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#023629] disabled:opacity-60 ${focusRing}`;

export const btnSecondary =
  `rounded border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-gray-100 disabled:opacity-60 ${focusRing}`;

export const btnSecondarySm =
  `rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black hover:bg-gray-100 disabled:opacity-60 ${focusRing}`;

export const btnDanger =
  `rounded border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 ${focusRing}`;

export const btnDangerSm =
  `rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-60 ${focusRing}`;
