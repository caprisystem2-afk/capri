// Party forms (client components). Money fields are typed in rupees;
// actions convert to paisa. Shown inside a Modal — see the *Modal
// launchers at the bottom of this file.

"use client";

import { useActionState, useEffect, useState } from "react";
import {
  addPartyAction,
  updatePartyAction,
} from "@/app/actions/parties";
import type { ActionState } from "@/app/actions/products";
import type { Party } from "@/lib/types";
import { Modal } from "@/components/modal";
import { SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { btnPrimary, btnSecondarySm, inputCls, labelCls } from "@/components/form-styles";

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

export function AddPartyForm({ onSuccess }: { onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(addPartyAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <PartyFields />
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Add Party</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditPartyForm({ party, onSuccess }: { party: Party; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(updatePartyAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={party.id} />
      <PartyFields party={party} />
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Save Changes</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AddPartyModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Add Party
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Party">
        <AddPartyForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function EditPartyModal({ party }: { party: Party }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit Party — ${party.name}`}>
        <EditPartyForm party={party} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
