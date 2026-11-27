// Receive Payment forms (client components). Money is typed in rupees;
// the action converts to paisa. Shown inside a Modal — see the
// ReceivePaymentModal launcher at the bottom of this file. Used on the
// Parties list (party chosen from the list) and on the party detail
// page (party fixed).

"use client";

import { useActionState, useEffect, useState } from "react";
import { receivePaymentAction, deletePaymentAction } from "@/app/actions/payments";
import type { ActionState } from "@/app/actions/products";
import { todayISO } from "@/lib/money";
import type { Party } from "@/lib/types";
import { Modal } from "@/components/modal";
import { btnDangerSm, btnPrimary, inputCls, labelCls } from "@/components/form-styles";

const initialState: ActionState = { ok: false, message: "" };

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
  onSuccess,
}: {
  /** Active parties to choose from; pass a single party to fix it. */
  parties: Party[];
  defaultPartyId?: string;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(receivePaymentAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  const fixedParty = parties.length === 1;
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fixedParty ? (
        <>
          <input type="hidden" name="party_id" value={parties[0].id} />
          <p className="text-sm text-gray-700 sm:col-span-2">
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
      <div className="flex items-end justify-end sm:col-start-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Receive Payment"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
        <p className="mt-2 text-xs text-gray-500">
          Paying more than the party owes is allowed — the extra amount is kept as a credit
          balance for the party.
        </p>
      </div>
    </form>
  );
}

export function ReceivePaymentModal({
  parties,
  defaultPartyId,
}: {
  parties: Party[];
  defaultPartyId?: string;
}) {
  const [open, setOpen] = useState(false);
  const fixedParty = parties.length === 1;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        Receive Payment
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={fixedParty ? `Receive Payment — ${parties[0].name}` : "Receive Payment"}
      >
        <ReceivePaymentForm
          parties={parties}
          defaultPartyId={defaultPartyId}
          onSuccess={() => setOpen(false)}
        />
      </Modal>
    </>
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
        className={btnDangerSm}
      >
        Delete
      </button>
    </form>
  );
}
