// Supabase Auth (Brief section 7.2: "Login with at least one admin
// user and password"). The single admin is a Supabase Auth user linked
// to an organization via their profiles row. Sessions are Supabase
// Auth JWTs stored in cookies by @supabase/ssr; the proxy (proxy.ts)
// refreshes them via lib/supabase/middleware, and the real check —
// a valid signed-in user — happens here, in server components /
// server actions.
//
// Speed: the signed-in user is resolved ONCE per request (React
// cache()) and shared by the layout, every page guard and every
// server action in that request. Verification uses getClaims(),
// which checks the JWT signature locally when the project uses
// asymmetric signing keys (no network round trip); when claims
// cannot be verified locally it falls back to getUser().

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export interface AuthUser {
  id: string;
  email: string | null;
}

/** The signed-in user for this request, or null. Memoized per
 *  request so layout + page + actions share one verification. */
export const getAuthUser: () => Promise<AuthUser | null> = cache(
  async (): Promise<AuthUser | null> => {
    const supabase = await createClient();
    try {
      const { data, error } = await supabase.auth.getClaims();
      if (!error && data?.claims?.sub) {
        return {
          id: data.claims.sub,
          email:
            typeof data.claims.email === "string" ? data.claims.email : null,
        };
      }
    } catch {
      // Fall through to the network check below.
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ? { id: user.id, email: user.email ?? null } : null;
  },
);

/** True when the current request carries a signed-in Supabase user. */
export async function isLoggedIn(): Promise<boolean> {
  return (await getAuthUser()) !== null;
}

/** Server-action / page guard: send logged-out users to /login. */
export async function requireAuth(): Promise<void> {
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
}
