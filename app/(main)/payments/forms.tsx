// Receive Payment forms (client components). Money is typed in rupees;
// the action converts to paisa. Used on the party detail page (party
// fixed) and on /payments/new (party chosen from the list).

"use client";

import { useActionState } from "react";
import { receivePaymentAction, deletePaymentAction } from "@/app/actions/payments";
import type { ActionState } from "@/app/actions/products";
import { todayISO } from "@/lib/money";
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

export function ReceivePaymentForm({
  parties,
  defaultPartyId,
}: {
  /** Active parties to choose from; pass a single party to fix it. */
  parties: Party[];
  defaultPartyId?: string;
}) {
  const [state, formAction, pending] = useActionState(receivePaymentAction, initialState);
  const fixedParty = parties.length === 1;
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {fixedParty ? (
        <>
          <input type="hidden" name="party_id" value={parties[0].id} />
          <p className="text-sm text-gray-700">
            Party: <span className="font-semibold text-black">{parties[0].name}</span>
          </p>
        </>
      ) : (
        <label className={labelCls}>
          Party *
          <select name="party_id" required defaultValue={defaultPartyId ?? ""} className={inputCls}>
            <option value="" disabled>
              Select party
            </option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.city ? ` (${p.city})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="0"
          step="0.01"
          required
          className={inputCls}
          placeholder="e.g. 10000"
        />
      </label>
      <label className={labelCls}>
        Remarks
        <input name="remarks" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Receive Payment"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Message state={state} />
        <p className="mt-2 text-xs text-gray-500">
          Paying more than the party owes is allowed — the extra amount is kept as a credit
          balance for the party.
        </p>
      </div>
    </form>
  );
}

/** Delete button for a STANDALONE payment only. Bill-linked payments
 *  never get this button — they can only go away with the whole bill. */
export function DeletePaymentButton({ paymentId, amountLabel }: { paymentId: string; amountLabel: string }) {
  return (
    <form action={deletePaymentAction}>
      <input type="hidden" name="id" value={paymentId} />
      <button
        type="submit"
        onClick={(e) => {
          if (
            !window.confirm(
              `Delete this payment of ${amountLabel}? The party balance will go back up. This cannot be undone.`,
            )
          ) {
            e.preventDefault();
          }
        }}
        className="rounded border border-red-300 bg-white px-2 py-1 text-xs text-red-700 hover:bg-red-50"
      >
        Delete
      </button>
    </form>
  );
}
