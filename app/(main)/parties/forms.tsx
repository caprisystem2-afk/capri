// Party forms (client components). Money fields are typed in rupees;
// actions convert to paisa.

"use client";

import { useActionState } from "react";
import {
  addPartyAction,
  updatePartyAction,
} from "@/app/actions/parties";
import type { ActionState } from "@/app/actions/products";
import type { Party } from "@/lib/types";

const initialState: ActionState = { ok: false, message: "" };

const inputCls = "rounded border border-gray-300 px-3 py-2 text-sm text-black";
const labelCls = "flex flex-col gap-1 text-sm font-semibold text-black";
const btnCls =
  "rounded bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532d] disabled:opacity-60";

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

function PartyFields({ party }: { party?: Party }) {
  return (
    <>
      <label className={labelCls}>
        Party Name *
        <input name="name" required defaultValue={party?.name ?? ""} className={inputCls} placeholder="e.g. Ali Traders" />
      </label>
      <label className={labelCls}>
        Phone
        <input name="phone" defaultValue={party?.phone ?? ""} className={inputCls} placeholder="e.g. 0300-1234567" />
      </label>
      <label className={labelCls}>
        Address
        <input name="address" defaultValue={party?.address ?? ""} className={inputCls} placeholder="Optional" />
      </label>
      <label className={labelCls}>
        Opening (Previous) Balance (Rs.)
        <input
          name="opening_balance"
          type="number"
          min="0"
          step="0.01"
          defaultValue={party ? party.opening_balance / 100 : "0"}
          className={inputCls}
        />
      </label>
      <label className={labelCls}>
        City
        <input name="city" defaultValue={party?.city ?? ""} className={inputCls} placeholder="Optional" />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Notes
        <input name="notes" defaultValue={party?.notes ?? ""} className={inputCls} placeholder="Optional" />
      </label>
    </>
  );
}

export function AddPartyForm() {
  const [state, formAction, pending] = useActionState(addPartyAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <PartyFields />
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Add Party"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditPartyForm({ party }: { party: Party }) {
  const [state, formAction, pending] = useActionState(updatePartyAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="id" value={party.id} />
      <PartyFields party={party} />
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Save Changes"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Message state={state} />
      </div>
    </form>
  );
}
