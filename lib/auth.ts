// Supabase Auth (Brief section 7.2: "Login with at least one admin
// user and password"). The single admin is a Supabase Auth user linked
// to an organization via their profiles row. Sessions are Supabase
// Auth JWTs stored in cookies by @supabase/ssr; the proxy (proxy.ts)
// refreshes them via lib/supabase/middleware, and the real check —
// a valid signed-in user — happens here, in server components /
// server actions.

import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/** True when the current request carries a signed-in Supabase user. */
export async function isLoggedIn(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user !== null;
}

/** Server-action / page guard: send logged-out users to /login. */
export async function requireAuth(): Promise<void> {
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
}
