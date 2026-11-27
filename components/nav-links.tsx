// Sidebar navigation with the current page highlighted. Client
// component because it reads the current path: exact match for "/",
// prefix match for the rest, so /sales/123 highlights Sales and
// /reports/daily-sales highlights Reports.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/stock", label: "Stock" },
  { href: "/sales", label: "Sales & Billing" },
  { href: "/parties", label: "Parties" },
  { href: "/expenses", label: "Expenses" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-row flex-wrap p-2 md:flex-col">
      {NAV.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`rounded px-3 py-2 text-sm ${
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
