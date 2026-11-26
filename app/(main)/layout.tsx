import { redirect } from "next/navigation";
import Link from "next/link";
import { isLoggedIn } from "@/lib/auth";
import { readSettings } from "@/lib/store";
import { logoutAction } from "@/app/actions/auth";

// Every protected page re-reads live JSON data on each request.
export const dynamic = "force-dynamic";

// Plain sidebar labels exactly as the guide names the modules.
const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/stock", label: "Stock" },
  { href: "/sales", label: "Sales & Billing" },
  { href: "/parties", label: "Parties" },
  { href: "/expenses", label: "Expenses" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // Real session check (the proxy only checks the cookie exists).
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
  const settings = await readSettings();

  return (
    <div className="flex min-h-screen">
      {/* Left sidebar — dark, flat */}
      <aside className="w-56 shrink-0 bg-[#1f2937] text-white">
        <div className="border-b border-gray-700 px-4 py-4">
          <p className="text-lg font-bold leading-tight">{settings.business_name}</p>
          <p className="text-xs text-gray-400">Trading &amp; Stock</p>
        </div>
        <nav className="flex flex-col p-2">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded px-3 py-2 text-sm text-gray-200 hover:bg-gray-700"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
          <span className="text-base font-semibold text-black">{settings.business_name}</span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-black hover:bg-gray-100"
            >
              Logout
            </button>
          </form>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
