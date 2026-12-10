// Vendor forms (client components), mirroring the Smart View
// vendors module: add / edit vendor in a modal, delete with a
// confirm, a "Record vendor payment" picker + pay form on the vendor
// detail page, a "Record Payment" modal for standalone payments
// against the vendor's balance (opening/old dues, no bill), and
// voiding a payment with a reason (the payment is kept as a voided
// row, never deleted).
//
// Backend contract (lib/types, lib/db, app/actions/vendors):
//   Vendor { id, name, company_name, phone, created_at }
//   VendorPayment { id, vendor_id, invoice_id (null = standalone),
//     payment_date, amount, method, reference, note,
//     status: "active" | "voided", void_reason, created_at }
//   getVendors() (active only, for the New Bill picker),
//   getAllVendors() (every vendor, for the list and old bills)
//   addVendorAction, updateVendorAction, deleteVendorAction,
//   reactivateVendorAction, recordVendorPaymentAction,
//   recordStandaloneVendorPaymentAction, voidVendorPaymentAction
//   — each returning { ok, message } like the other actions
//   (delete / reactivate return void).
// Shown inside a Modal — see the *Modal launchers at the bottom.

"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import {
  addVendorAction,
  deleteVendorAction,
  reactivateVendorAction,
  recordStandaloneVendorPaymentAction,
  recordVendorPaymentAction,
  updateVendorAction,
  updateVendorPaymentAction,
  voidVendorPaymentAction,
  type VendorActionState,
} from "@/app/actions/vendors";
import { formatRs, todayISO } from "@/lib/money";
import type { Vendor, VendorPayment } from "@/lib/types";
import { Modal } from "@/components/modal";
import { ConfirmSubmitButton, SubmitButton, useSubmitGuard } from "@/components/submit-button";
import {
  btnDangerSm,
  btnPrimary,
  btnSecondarySm,
  inputCls,
  labelCls,
} from "@/components/form-styles";

const initialState: VendorActionState = { ok: false, message: "" };

function Message({ state }: { state: VendorActionState }) {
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

const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Other"] as const;

export function VendorForm({
  vendor,
  onSuccess,
}: {
  vendor?: Vendor;
  onSuccess?: () => void;
}) {
  const editing = vendor !== undefined;
  const [state, formAction, pending] = useActionState(
    editing ? updateVendorAction : addVendorAction,
    initialState,
  );
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    // Stay open when the save carried a warning the user must read
    // (opening balance not saved yet, before the SQL update runs).
    if (state.ok && !state.message.includes("not saved yet")) onSuccess?.();
  }, [state.ok, state.message, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {vendor && <input type="hidden" name="id" value={vendor.id} />}
      <label className={labelCls}>
        Vendor Name *
        <input
          name="name"
          required
          defaultValue={vendor?.name ?? ""}
          className={inputCls}
          placeholder="e.g. Umar Ahmad"
        />
      </label>
      <label className={labelCls}>
        Company
        <input
          name="company_name"
          defaultValue={vendor?.company_name ?? ""}
          className={inputCls}
          placeholder="Optional"
        />
      </label>
      <label className={labelCls}>
        Phone
        <input
          name="phone"
          defaultValue={vendor?.phone ?? ""}
          className={inputCls}
          placeholder="Optional"
        />
      </label>
      <label className={labelCls}>
        Opening (Previous) Balance (Rs.)
        <input
          name="opening_balance"
          type="number"
          min="0"
          step="0.01"
          defaultValue={vendor ? vendor.opening_balance / 100 : "0"}
          className={inputCls}
        />
        <span className="mt-1 block text-xs font-normal text-gray-500">
          Amount already owed to this vendor before the first bill here.
        </span>
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">
          {editing ? "Save Changes" : "Add Vendor"}
        </SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AddVendorModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Add Vendor
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Vendor">
        <VendorForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function EditVendorModal({ vendor }: { vendor: Vendor }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit Vendor — ${vendor.name}`}>
        <VendorForm vendor={vendor} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function ReactivateVendorButton({ vendor }: { vendor: Vendor }) {
  return (
    <form action={reactivateVendorAction}>
      <input type="hidden" name="id" value={vendor.id} />
      <SubmitButton className={btnSecondarySm} pendingLabel="Working…">
        Reactivate
      </SubmitButton>
    </form>
  );
}

export function DeleteVendorButton({ vendor }: { vendor: Vendor }) {
  return (
    <form action={deleteVendorAction}>
      <input type="hidden" name="id" value={vendor.id} />
      <ConfirmSubmitButton confirmMessage={`Delete vendor ${vendor.name}? Bills already linked to this vendor keep their vendor. This cannot be undone.`} className={btnDangerSm}>Delete</ConfirmSubmitButton>
    </form>
  );
}

/** One bill of this vendor that still owes money. */
export interface PayableBill {
  id: string;
  /** e.g. "INV-0001 — Ali Traders" */
  label: string;
  /** YYYY-MM-DD */
  date: string;
  /** Still owed on this bill, in paisa. */
  pending: number;
}

function VendorPaymentForm({
  vendorId,
  bill,
}: {
  vendorId: string;
  bill: PayableBill;
}) {
  const [state, formAction, pending] = useActionState(
    recordVendorPaymentAction,
    initialState,
  );
  const guardSubmit = useSubmitGuard(pending);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="vendor_id" value={vendorId} />
      <input type="hidden" name="invoice_id" value={bill.id} />
      <p className="text-sm text-gray-700 sm:col-span-2">
        Remaining vendor balance on this bill:{" "}
        <span className="font-semibold text-black">{formatRs(bill.pending)}</span>. A payment
        cannot be more than this amount.
      </p>
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="1"
          max={bill.pending / 100}
          step="0.01"
          required
          className={inputCls}
          placeholder="0"
        />
      </label>
      <label className={labelCls}>
        Payment Date *
        <input name="payment_date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Method
        <select name="method" defaultValue="Cash" className={inputCls}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Reference
        <input name="reference" className={inputCls} placeholder="Optional" />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Note
        <input name="note" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…" disabled={bill.pending <= 0}>
          Pay vendor
        </SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

/** Bill picker + pay form on the vendor detail page. Only bills
 *  with pending > 0 are offered; when none are left, there is
 *  nothing to pay. */
export function VendorRecordPaymentForm({
  vendorId,
  bills,
}: {
  vendorId: string;
  bills: PayableBill[];
}) {
  const [selectedId, setSelectedId] = useState(bills[0]?.id ?? "");
  const selected = bills.find((b) => b.id === selectedId) ?? bills[0] ?? null;

  if (bills.length === 0 || !selected) {
    return <p className="text-sm text-gray-600">All bills for this vendor are fully paid — there is no bill left to pay against.</p>;
  }

  return (
    <div>
      <label className={`${labelCls} mb-3`}>
        Bill to pay against
        <select
          value={selected.id}
          onChange={(e) => setSelectedId(e.target.value)}
          className={inputCls}
        >
          {bills.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label} — {b.date} — pending {formatRs(b.pending)}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-3">
        <VendorPaymentForm key={selected.id} vendorId={vendorId} bill={selected} />
      </div>
    </div>
  );
}

/**
 * Standalone payment form: pays the vendor against their balance
 * (opening/old dues) with no bill. Same fields as the bill payment
 * form; the amount can never pass the closing balance (payable).
 */
function StandaloneVendorPaymentForm({
  vendorId,
  vendorName,
  closingBalance,
  onSuccess,
}: {
  vendorId: string;
  vendorName: string;
  /** Closing balance (payable) in paisa. */
  closingBalance: number;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(
    recordStandaloneVendorPaymentAction,
    initialState,
  );
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="vendor_id" value={vendorId} />
      <p className="text-sm text-gray-700 sm:col-span-2">
        Pay {vendorName} against their balance — for opening or old dues
        with no bill. Closing balance (payable):{" "}
        <span className="font-semibold text-black">{formatRs(closingBalance)}</span>.
        A payment cannot be more than this amount.
      </p>
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="1"
          max={closingBalance / 100}
          step="0.01"
          required
          className={inputCls}
          placeholder="0"
        />
      </label>
      <label className={labelCls}>
        Payment Date *
        <input name="payment_date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Method
        <select name="method" defaultValue="Cash" className={inputCls}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Reference
        <input name="reference" className={inputCls} placeholder="Optional" />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Note
        <input name="note" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…" disabled={closingBalance <= 0}>
          Pay vendor
        </SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

/** "Record Payment" launcher on the vendor detail page: opens the
 *  standalone payment modal (pay opening/old dues, no bill). */
export function RecordPaymentModal({
  vendorId,
  vendorName,
  closingBalance,
}: {
  vendorId: string;
  vendorName: string;
  /** Closing balance (payable) in paisa. */
  closingBalance: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        Record Payment
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Record Payment — ${vendorName}`}>
        <StandaloneVendorPaymentForm
          vendorId={vendorId}
          vendorName={vendorName}
          closingBalance={closingBalance}
          onSuccess={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

export function VoidVendorPaymentButton({ paymentId }: { paymentId: string }) {
  const [showReason, setShowReason] = useState(false);
  const [state, formAction, pending] = useActionState(
    voidVendorPaymentAction,
    initialState,
  );
  const guardSubmit = useSubmitGuard(pending);

  if (!showReason) {
    return (
      <button type="button" onClick={() => setShowReason(true)} className={btnDangerSm}>
        Void
      </button>
    );
  }

  return (
    <form action={formAction} onSubmit={guardSubmit} className="min-w-55">
      <input type="hidden" name="vendor_payment_id" value={paymentId} />
      {state.message && !state.ok && <p className="mb-2 text-sm text-red-700">{state.message}</p>}
      <label className={labelCls}>
        Reason for void
        <input
          name="reason"
          type="text"
          required
          className={inputCls}
          placeholder="e.g. entered by mistake"
        />
      </label>
      <div className="mt-2 flex gap-2">
        <SubmitButton className={btnDangerSm} pendingLabel="Voiding…">Confirm void</SubmitButton>
        <button type="button" onClick={() => setShowReason(false)} className={btnSecondarySm}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function BackToVendorsLink() {
  return (
    <p className="text-sm">
      <Link prefetch={false} href="/vendors" className="text-[#023f30] underline">
        ← Back to Vendors
      </Link>
    </p>
  );
}

/** Edit an active vendor payment. Voided payments stay frozen. */
function EditVendorPaymentForm({
  payment,
  onSuccess,
}: {
  payment: VendorPayment;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateVendorPaymentAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="vendor_payment_id" value={payment.id} />
      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="1"
          step="0.01"
          required
          defaultValue={payment.amount / 100}
          className={inputCls}
        />
      </label>
      <label className={labelCls}>
        Payment Date *
        <input name="payment_date" type="date" required defaultValue={payment.payment_date} className={inputCls} />
      </label>
      <label className={labelCls}>
        Method
        <select name="method" defaultValue={payment.method ?? "Cash"} className={inputCls}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Reference
        <input name="reference" defaultValue={payment.reference ?? ""} className={inputCls} placeholder="Optional" />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Note
        <input name="note" defaultValue={payment.note ?? ""} className={inputCls} placeholder="Optional" />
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

export function EditVendorPaymentModal({ payment }: { payment: VendorPayment }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit Vendor Payment">
        <EditVendorPaymentForm payment={payment} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
