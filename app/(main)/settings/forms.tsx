// Settings forms (client components): business settings, and the
// manual backup restore upload. Restoring REPLACES all current data,
// so the form asks for confirmation first and the server action
// validates the whole file before writing anything.

"use client";

import { useActionState } from "react";
import { SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { saveSettingsAction } from "@/app/actions/settings";
import { restoreBackupAction } from "@/app/actions/backup";
import type { ActionState } from "@/app/actions/products";
import type { Settings } from "@/lib/types";

const initialState: ActionState = { ok: false, message: "" };

const inputCls = "rounded border border-gray-300 px-3 py-2 text-sm text-black";
const labelCls = "flex flex-col gap-1 text-sm font-semibold text-black";
const btnCls =
  "rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629] disabled:opacity-60";

function Message({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p
      className={`mt-3 rounded border px-3 py-2 text-sm ${
        state.ok
          ? "border-green-300 bg-green-50 text-green-900"
          : "border-red-300 bg-red-50 text-red-800"
      }`}
    >
      {state.message}
    </p>
  );
}

export function SettingsForm({ settings }: { settings: Settings }) {
  const [state, formAction, pending] = useActionState(saveSettingsAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        Business Name *
        <input name="business_name" required defaultValue={settings.business_name} className={inputCls} />
      </label>
      <label className={labelCls}>
        Phone
        <input name="phone" defaultValue={settings.phone} className={inputCls} />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Address
        <input name="address" defaultValue={settings.address} className={inputCls} />
      </label>
      <label className={labelCls}>
        Invoice Prefix *
        <input
          name="invoice_prefix"
          required
          defaultValue={settings.invoice_prefix}
          className={inputCls}
          placeholder="e.g. INV"
        />
        <span className="text-xs font-normal text-gray-500">
          Letters, digits or dashes only, up to 10 characters. Used on printed bills and in new
          bill numbers.
        </span>
      </label>
      <div className="flex items-end justify-end">
        <SubmitButton className={btnCls} pendingLabel="Saving…">Save Settings</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function RestoreBackupForm() {
  const [state, formAction, pending] = useActionState(restoreBackupAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (
          !window.confirm(
            "Restore this backup? This will REPLACE all current data — products, stock, parties, bills, payments, expenses and settings — with the data in the backup file. This cannot be undone.",
          )
        ) {
          e.preventDefault();
          return;
        }
        guardSubmit(e);
      }}
      className="mt-3 flex flex-wrap items-end gap-3"
    >
      <label className={labelCls}>
        Backup File (.json) *
        <input
          type="file"
          name="backup"
          accept=".json,application/json"
          required
          className="rounded border border-gray-300 px-3 py-2 text-sm text-black"
        />
      </label>
      <SubmitButton
        className="rounded border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
        pendingLabel="Restoring…"
      >
        Restore Backup
      </SubmitButton>
      <div className="w-full">
        <Message state={state} />
        <p className="mt-2 text-xs text-gray-500">
          Only files downloaded from this app can be restored. A file that is not a valid backup
          is rejected and nothing is changed.
        </p>
      </div>
    </form>
  );
}
