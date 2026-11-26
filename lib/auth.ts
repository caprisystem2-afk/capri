// Single-admin auth (Brief section 7.2: "Login with at least one admin
// user and password"). Demo admin, overridable with env vars.
// On login a random token is stored in data/sessions.json (git-ignored)
// and set as an httpOnly cookie for 24 hours.
// NOTE: the proxy (proxy.ts) only checks the cookie EXISTS. Real session
// validation happens here, in server components / server actions, because
// the proxy must stay light and must not read the data files.

import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomUUID } from "crypto";
import { readTable, writeTable } from "./store";
import type { Session } from "./types";

export const COOKIE_NAME = "tss_session";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/** Demo admin. Override with ADMIN_EMAIL / ADMIN_PASSWORD env vars. */
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@demo.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "demo1234";

/** True when the email/password match the single admin account. */
export function checkAdminCredentials(email: string, password: string): boolean {
  return email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() && password === ADMIN_PASSWORD;
}

/** Create a session row and return its token. */
export async function createSession(): Promise<string> {
  const token = randomUUID();
  const now = new Date();
  const sessions = await readTable("sessions");
  const kept = sessions.filter((s) => new Date(s.expires_at).getTime() > now.getTime());
  kept.push({
    token,
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  } satisfies Session);
  await writeTable("sessions", kept);
  return token;
}

/** True when the token exists in sessions.json and has not expired. */
export async function isValidSession(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const sessions = await readTable("sessions");
  const found = sessions.find((s) => s.token === token);
  if (!found) return false;
  return new Date(found.expires_at).getTime() > Date.now();
}

/** Delete a session row (logout). */
export async function deleteSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  const sessions = await readTable("sessions");
  await writeTable(
    "sessions",
    sessions.filter((s) => s.token !== token),
  );
}

/** The session token from the request cookie, if any. */
export async function getSessionToken(): Promise<string | undefined> {
  const jar = await cookies();
  return jar.get(COOKIE_NAME)?.value;
}

/** True when the current request carries a valid session. */
export async function isLoggedIn(): Promise<boolean> {
  return isValidSession(await getSessionToken());
}

/** Server-action / page guard: send logged-out users to /login. */
export async function requireAuth(): Promise<void> {
  if (!(await isLoggedIn())) {
    redirect("/login");
  }
}
