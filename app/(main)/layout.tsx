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
  // Real session check (the proxy refreshes the Supabase session)
  // and the settings read run together, not one after the other.
  const [loggedIn, settings] = await Promise.all([isLoggedIn(), getSettings()]);
  if (!loggedIn) {
    redirect("/login");
  }

  return (
    // Header navigation (top bar) instead of a left sidebar: logo and
    // business name on the left, the route links in one row that never
    // wraps (scrolls with a hidden scrollbar on narrow screens), Logout
    // on the right.
    <div className="flex min-h-screen flex-col">
      {/* Top header — deep green, flat */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 bg-[#023f30] px-4 py-3 text-white sm:flex-nowrap sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Image
            src="/logo.png"
            alt="Capri logo"
            width={457}
            height={311}
            className="h-auto w-11 shrink-0"
            priority
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-base font-bold" title={settings.business_name}>
              {settings.business_name}
            </p>
            <p className="text-xs text-[#a8d5c2]">Trading &amp; Stock</p>
          </div>
        </div>
        {/* On phones the nav drops to its own full-width row under the
            logo (still one row that scrolls, never wraps); from sm up
            it sits in the header row exactly as before. */}
        <div className="order-3 w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
          <NavLinks />
        </div>
        <form action={logoutAction} className="ml-auto shrink-0 sm:ml-0">
          <button
            type="submit"
            className="rounded border border-[#0a5c45] bg-[#023f30] px-3 py-1.5 text-sm text-white hover:bg-[#0a5c45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Logout
          </button>
        </form>
      </header>
      <main className="min-w-0 flex-1 p-4 pb-24 sm:p-6 sm:pb-24">{children}</main>
      <ChatFab />
    </div>
  );
}
