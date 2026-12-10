// Header navigation with the current page highlighted. Client
// component because it reads the current path: exact match for "/",
// prefix match for the rest, so /sales/123 highlights Sales and
// /reports/daily-sales highlights Reports. One row that never wraps:
// on narrow screens the row scrolls with a hidden scrollbar.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/daily", label: "Daily" },
  { href: "/chat", label: "Chatbot" },
  { href: "/stock", label: "Stock" },
  { href: "/sales", label: "Sales & Billing" },
  { href: "/parties", label: "Parties" },
  { href: "/vendors", label: "Vendors" },
  { href: "/expenses", label: "Expenses" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap">
      {NAV.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded px-3 py-2 text-sm ${
              active
                ? "bg-[#0b6e4f] font-semibold text-white"
                : "text-[#d1e7dd] hover:bg-[#0a5c45]"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
