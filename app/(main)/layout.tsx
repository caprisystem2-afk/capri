import { redirect } from "next/navigation";
import Image from "next/image";
import { isLoggedIn } from "@/lib/auth";
import { getSettings } from "@/lib/db";
import { logoutAction } from "@/app/actions/auth";
import { NavLinks } from "@/components/nav-links";
import { ChatFab } from "@/components/chat-fab";

// Every protected page re-reads live data on each request.
export const dynamic = "force-dynamic";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // Real session check (the proxy refreshes the Supabase session).
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
  const settings = await getSettings();

  return (
    // Header navigation (top bar) instead of a left sidebar: logo and
    // business name on the left, the route links in one row that never
    // wraps (scrolls with a hidden scrollbar on narrow screens), Logout
    // on the right.
    <div className="flex min-h-screen flex-col">
      {/* Top header — deep green, flat */}
      <header className="flex shrink-0 items-center gap-4 bg-[#023f30] px-5 py-3 text-white">
        <div className="flex shrink-0 items-center gap-3">
          <Image
            src="/logo.png"
            alt="Capri logo"
            width={457}
            height={311}
            className="h-auto w-11"
            priority
          />
          <div className="leading-tight">
            <p className="text-base font-bold">{settings.business_name}</p>
            <p className="text-xs text-[#a8d5c2]">Trading &amp; Stock</p>
          </div>
        </div>
        <NavLinks />
        <form action={logoutAction} className="shrink-0">
          <button
            type="submit"
            className="rounded border border-[#0a5c45] bg-[#023f30] px-3 py-1.5 text-sm text-white hover:bg-[#0a5c45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Logout
          </button>
        </form>
      </header>
      <main className="flex-1 p-6">{children}</main>
      <ChatFab />
    </div>
  );
}
