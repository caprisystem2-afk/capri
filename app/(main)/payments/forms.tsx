// Receive Payment forms (client components). Money is typed in rupees;
// the action converts to paisa. Shown inside a Modal — see the
// ReceivePaymentModal launcher at the bottom of this file. Used on the
// Parties list (party chosen from the list) and on the party detail
// page (party fixed).

"use client";

import { useActionState, useEffect, useState } from "react";
import { receivePaymentAction, deletePaymentAction, updatePaymentAction } from "@/app/actions/payments";
import type { ActionState } from "@/app/actions/products";
import { todayISO } from "@/lib/money";
import type { Party, Payment } from "@/lib/types";
import { Modal } from "@/components/modal";
import { ConfirmSubmitButton, SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { btnDangerSm, btnPrimary, btnSecondarySm, inputCls, labelCls } from "@/components/form-styles";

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
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  const fixedParty = parties.length === 1;
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Receive Payment</SubmitButton>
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
      <ConfirmSubmitButton confirmMessage={`Delete this payment of ${amountLabel}? The party balance will go back up. This cannot be undone.`} className={btnDangerSm}>Delete</ConfirmSubmitButton>
    </form>
  );
}

/** Edit a standalone payment. Bill-linked payments are edited
 *  through Edit Bill, so this is only offered for standalone ones. */
function EditPaymentForm({
  payment,
  onSuccess,
}: {
  payment: Payment;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updatePaymentAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={payment.id} />
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={payment.date} className={inputCls} />
      </label>
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={payment.amount / 100}
          className={inputCls}
        />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Remarks
        <input name="remarks" defaultValue={payment.remarks} className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">
          Save Changes
        </SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditPaymentModal({ payment }: { payment: Payment }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit Payment">
        <EditPaymentForm payment={payment} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
