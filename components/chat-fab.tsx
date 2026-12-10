// Floating chat button shown on every (main) page except /chat itself.
// Plain speech bubble, no sparkles, no AI icon. Hidden on print.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function ChatFab() {
  const pathname = usePathname();
  if (pathname === "/chat" || pathname.startsWith("/chat/")) {
    return null;
  }
  return (
    <Link prefetch={false}
      href="/chat"
      aria-label="Open chatbot"
      className="fixed right-4 bottom-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#023f30] text-white shadow-md hover:bg-[#023629] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30] print:hidden"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6"
        aria-hidden="true"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    </Link>
  );
}
