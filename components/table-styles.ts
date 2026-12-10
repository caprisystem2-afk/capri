// One consistent table style for every list table in the app:
// pale-green header row, subtle green row hover, right-aligned numbers.

export const tableCls = "w-full border-collapse text-sm";

export const headRowCls = "border-b border-[#cfe3d8] bg-[#e9f4ec] text-left";

export const thCls = "py-2 pr-3 font-semibold text-black";

export const thNumCls = "py-2 pr-3 text-right font-semibold whitespace-nowrap text-black";

export const rowCls = "border-b border-gray-200 hover:bg-[#e9f4ec]";

// Money never wraps mid-figure on narrow screens; the table's
// overflow-x-auto container scrolls instead.
export const tdNumCls = "py-2 pr-3 text-right whitespace-nowrap tabular-nums";

// Phone cards (<640px): wide list tables render as stacked cards so
// every figure is readable without sideways scrolling. The table
// itself is hidden below sm and shown unchanged from sm up.
export const cardListCls = "mt-3 flex flex-col gap-3 sm:hidden";
export const cardCls = "rounded border border-[#cfe3d8] bg-white p-4";
export const cardTitleCls = "text-base font-bold break-words text-black";
export const cardRowCls = "mt-1.5 flex items-baseline justify-between gap-3 text-sm";
export const cardLabelCls = "shrink-0 text-gray-600";
export const cardValueCls = "text-right font-semibold whitespace-nowrap tabular-nums text-black";
export const tableWrapCls = "mt-3 hidden overflow-x-auto sm:block";
