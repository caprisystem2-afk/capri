// Request gate (Next.js 16 calls this file "proxy"; it replaces the
// deprecated middleware.ts — same behaviour, new name).
// This only checks that a session cookie EXISTS. The real check — token
// present in data/sessions.json and not expired — happens in lib/auth.ts
// inside the protected layout and in every server action, because the
// proxy must not read the data files. An attacker with a forged cookie
// gets redirected to /login by the layout anyway.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Keep this in sync with COOKIE_NAME in lib/auth.ts. Deliberately NOT
// imported from there: the proxy must stay standalone and not pull in
// the data store.
const COOKIE_NAME = "tss_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = request.cookies.has(COOKIE_NAME);

  // Logged-in admin visiting /login goes straight to the dashboard.
  if (pathname === "/login" && hasCookie) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Everything except /login needs a session cookie.
  if (pathname !== "/login" && !hasCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next.js internals and static assets so CSS/JS/images always load.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
