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
