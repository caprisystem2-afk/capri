// Auth server actions: login and logout.

"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import {
  COOKIE_NAME,
  SESSION_TTL_MS,
  checkAdminCredentials,
  createSession,
  deleteSession,
  getSessionToken,
} from "@/lib/auth";

export type LoginState = { ok: boolean; message: string };

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { ok: false, message: "Email and password are required." };
  }
  if (!checkAdminCredentials(email, password)) {
    return { ok: false, message: "Wrong email or password." };
  }

  const token = await createSession();
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
    sameSite: "lax",
  });
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const token = await getSessionToken();
  await deleteSession(token);
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
  redirect("/login");
}
