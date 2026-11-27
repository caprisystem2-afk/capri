// Request gate (Next.js 16 calls this file "proxy"; it replaces the
// deprecated middleware.ts — same behaviour, new name).
// Session refresh and validation live in lib/supabase/middleware
// (updateSession): it refreshes the Supabase Auth session and
// redirects signed-out users to /login and signed-in users away
// from /login. The real per-request check — a valid user — also
// happens in lib/auth.ts inside the protected layout and in every
// server action.

import { updateSession } from "@/lib/supabase/middleware";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip Next.js internals and static assets so CSS/JS/images always load.
  // The public logo files must be listed here too: otherwise the auth
  // redirect turns /logo.png into a 307 and next/image fails to load it.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo.png|icon.png|opengraph-image.png).*)"],
};
