import { redirect } from "next/navigation";
import Image from "next/image";
import { isLoggedIn } from "@/lib/auth";
import { getSettings } from "@/lib/db";
import { logoutAction } from "@/app/actions/auth";
import { NavLinks } from "@/components/nav-links";

// Every protected page re-reads live data on each request.
export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // Real session check (the proxy refreshes the Supabase session).
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
  const settings = await getSettings();

  return (
    // Sidebar on the left at desktop widths; stacked as a top bar on
    // narrow screens, so the 224px sidebar never squeezes the content
    // column below the width of its fixed-size controls (search input,
    // file input, paid-amount input) and causes horizontal overflow.
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Left sidebar — deep green, flat */}
      <aside className="w-full shrink-0 bg-[#023f30] text-white md:w-56">
        <div className="border-b border-[#0a5c45] px-5 py-4">
          <Image
            src="/logo.png"
            alt="Capri logo"
            width={457}
            height={311}
            className="h-auto w-28"
            priority
          />
          <p className="mt-2 text-lg font-bold leading-tight">{settings.business_name}</p>
          <p className="text-xs text-[#a8d5c2]">Trading &amp; Stock</p>
        </div>
        <NavLinks />
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[#cfe3d8] bg-white px-6 py-3">
          <span className="text-base font-semibold text-black">{settings.business_name}</span>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30]"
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
