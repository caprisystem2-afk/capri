"use client";

import Image from "next/image";
import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";

const initialState: LoginState = { ok: false, message: "" };

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f0f7f3] px-4">
      <div className="w-full max-w-sm rounded border border-[#cfe3d8] bg-white p-6">
        <Image
          src="/logo.png"
          alt="Capri logo"
          width={457}
          height={311}
          className="mx-auto h-auto w-11"
          priority
        />
        <h1 className="mt-4 text-center text-xl font-bold text-black">Login</h1>
        <p className="mt-1 text-center text-xs text-gray-600">Trading &amp; Stock Management</p>

        {state.message && (
          <p className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {state.message}
          </p>
        )}

        <form action={formAction} className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            Email
            <input
              type="email"
              name="email"
              required
              autoComplete="username"
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-normal text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-black">
            Password
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
              className="rounded border border-gray-300 px-3 py-1.5 text-sm font-normal text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="mt-1 rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30] disabled:opacity-60"
          >
            {pending ? "Logging in…" : "Login"}
          </button>
        </form>
      </div>
    </div>
  );
}
