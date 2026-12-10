// Daily page forms (client components). One "Add Entry" modal is
// the single entry point for the whole day's cash book: pick the
// type, type the amount, and the server posts it to the right
// ledger. Party/vendor pickers accept a typed new name (quick
// add) so a first-time user never has to leave this page.
// Shown inside a Modal — see the *Modal launchers at the bottom.

"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import {
  addDailyEntryAction,
  deleteDailyEntryAction,
  setBankBalanceAction,
  updateDailyEntryAction,
} from "@/app/actions/daily";
import type { ActionState } from "@/app/actions/products";
import { DAILY_ENTRY_TYPES, dailyTypeMeta } from "@/lib/daily-math";
import type { DailyEntry, ExpenseCategory, Party, Vendor } from "@/lib/types";
import { Modal } from "@/components/modal";
import {
  btnDangerSm,
  btnPrimary,
  btnSecondarySm,
  inputCls,
  labelCls,
} from "@/components/form-styles";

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

export interface DailyFormData {
  parties: Party[];
  vendors: Vendor[];
  categories: ExpenseCategory[];
  employeeNames: string[];
  date: string;
}

function EntryFields({
  data,
  entry,
}: {
  data: DailyFormData;
  entry?: DailyEntry;
}) {
  const [type, setType] = useState<string>(entry?.entry_type ?? "home_expense");
  const meta = dailyTypeMeta(type);
  const [partyChoice, setPartyChoice] = useState(entry?.party_id ?? "");
  const [vendorChoice, setVendorChoice] = useState(entry?.vendor_id ?? "");
  const activeParties = data.parties.filter((p) => p.is_active);
  const activeCategories = data.categories.filter((c) => c.is_active);

  return (
    <>
      <label className={`${labelCls} sm:col-span-2`}>
        Entry ki Type *
        <select
          name="entry_type"
          required
          value={type}
          onChange={(e) => setType(e.target.value)}
          className={inputCls}
        >
          {DAILY_ENTRY_TYPES.map((m) => (
            <option key={m.type} value={m.type}>
              {m.label} — {m.direction === "in" ? "Paisa Aayega" : "Paisa Jayega"}
            </option>
          ))}
        </select>
      </label>

      <label className={labelCls}>
        Amount (Rs.) *
        <input
          name="amount"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={entry ? entry.amount / 100 : ""}
          className={inputCls}
          placeholder="e.g. 5000"
        />
      </label>
      <label className={labelCls}>
        Date *
        <input
          name="date"
          type="date"
          required
          defaultValue={entry?.date ?? data.date}
          className={inputCls}
        />
      </label>

      {meta?.needs === "party" && (
        <>
          <label className={labelCls}>
            Party Select Karo
            <select
              name="party_id"
              value={partyChoice}
              onChange={(e) => setPartyChoice(e.target.value)}
              className={inputCls}
            >
              <option value="">— Nayi party neeche likho —</option>
              {activeParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {partyChoice === "" && (
            <>
              <label className={labelCls}>
                Nayi Party ka Naam *
                <input name="new_party_name" className={inputCls} placeholder="e.g. Ali Traders" />
              </label>
              <label className={labelCls}>
                Party ka Purana Balance (Rs.)
                <input
                  name="new_party_opening"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue="0"
                  className={inputCls}
                />
              </label>
            </>
          )}
        </>
      )}

      {(meta?.needs === "vendor" || meta?.needs === "vendor-optional") && (
        <>
          <label className={labelCls}>
            Vendor Select Karo{meta.needs === "vendor-optional" ? " (agar vendor hai to)" : ""}
            <select
              name="vendor_id"
              value={vendorChoice}
              onChange={(e) => setVendorChoice(e.target.value)}
              className={inputCls}
            >
              <option value="">
                {meta.needs === "vendor-optional"
                  ? "— Vendor nahi hai / naya likho —"
                  : "— Naya vendor neeche likho —"}
              </option>
              {data.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {!v.is_active ? " (deactivated)" : ""}
                </option>
              ))}
            </select>
          </label>
          {vendorChoice === "" && (
            <>
              <label className={labelCls}>
                Naye Vendor ka Naam{meta.needs === "vendor" ? " *" : ""}
                <input name="new_vendor_name" className={inputCls} placeholder="e.g. Ahmed Supplier" />
              </label>
              <label className={labelCls}>
                Vendor ko Dena Hai (Purana Balance Rs.)
                <input
                  name="new_vendor_opening"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue="0"
                  className={inputCls}
                />
              </label>
            </>
          )}
        </>
      )}

      {meta?.needs === "employee" && (
        <label className={labelCls}>
          Employee ka Naam *
          <input
            name="employee_name"
            required
            defaultValue={entry?.employee_name ?? ""}
            className={inputCls}
            placeholder="e.g. Bilal"
            list="daily-employee-names"
          />
          <datalist id="daily-employee-names">
            {data.employeeNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
      )}

      {type === "other_expense" && (
        <label className={labelCls}>
          Category
          <select name="category_id" defaultValue={entry?.category_id ?? ""} className={inputCls}>
            <option value="">Other</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className={`${labelCls} sm:col-span-2`}>
        Note
        <input
          name="note"
          defaultValue={entry?.note ?? ""}
          className={inputCls}
          placeholder="Optional — e.g. rashan, petrol, salary"
        />
      </label>
    </>
  );
}

export function AddEntryForm({
  data,
  onSuccess,
}: {
  data: DailyFormData;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(addDailyEntryAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <EntryFields data={data} />
      <div className="flex items-end justify-end sm:col-span-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Save ho raha hai…" : "Entry Save Karo"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditEntryForm({
  data,
  entry,
  onSuccess,
}: {
  data: DailyFormData;
  entry: DailyEntry;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateDailyEntryAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={entry.id} />
      <EntryFields data={data} entry={entry} />
      <div className="flex items-end justify-end sm:col-span-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Save ho raha hai…" : "Changes Save Karo"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function DeleteEntryButton({
  entryId,
  date,
  amountLabel,
}: {
  entryId: string;
  date: string;
  amountLabel: string;
}) {
  return (
    <form action={deleteDailyEntryAction}>
      <input type="hidden" name="id" value={entryId} />
      <input type="hidden" name="date" value={date} />
      <button
        type="submit"
        onClick={(e) => {
          if (
            !window.confirm(
              `Ye entry (${amountLabel}) delete kar dein? Us ka asar har jagah se wapas ho jayega.`,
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

export function SetBankBalanceForm({
  date,
  opening,
  onSuccess,
}: {
  date: string;
  opening: number;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(setBankBalanceAction, initialState);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={date} className={inputCls} />
      </label>
      <label className={labelCls}>
        Bank / Cash Balance (Rs.) *
        <input
          name="opening_balance"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={opening / 100}
          className={inputCls}
          placeholder="e.g. 1000000"
        />
      </label>
      <p className="text-sm text-gray-600 sm:col-span-2">
        Din ki shuruaat mein bank/cash mein jitna paisa hai, wo likho. Us ke baad har entry par
        balance khud update hota rahega.
      </p>
      <div className="flex items-end justify-end sm:col-span-2">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Save ho raha hai…" : "Balance Set Karo"}
        </button>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

/** First-time setup strip: quick links to set up vendors,
 *  parties and stock once, then live on the Daily page.
 *  Dismissible; the choice is remembered in this browser. */
export function SetupStrip() {
  const [hidden, setHidden] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem("capri-daily-setup-hidden") === "1",
  );
  if (hidden) return null;
  return (
    <section className="mt-4 rounded border border-[#cfe3d8] bg-[#e9f4ec] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-black">Pehle ye add karo (sirf ek dafa)</h2>
        <button
          type="button"
          className={btnSecondarySm}
          onClick={() => {
            window.localStorage.setItem("capri-daily-setup-hidden", "1");
            setHidden(true);
          }}
        >
          Chhupao
        </button>
      </div>
      <p className="mt-1 text-sm text-gray-700">
        Apna stock, vendors aur parties ek dafa add kar lo. Us ke baad roz ka saara kaam isi
        Daily page se hoga — entry likho, sab kuch khud update ho jayega.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link prefetch={false} href="/vendors" className={btnPrimary}>
          + Add Vendor
        </Link>
        <Link prefetch={false} href="/parties" className={btnPrimary}>
          + Add Party
        </Link>
        <Link prefetch={false} href="/stock" className={btnPrimary}>
          + Add Item / Stock
        </Link>
      </div>
    </section>
  );
}

export function AddEntryModal({ data }: { data: DailyFormData }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Entry Add Karo
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Entry Add Karo">
        <AddEntryForm data={data} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function EditEntryModal({
  data,
  entry,
}: {
  data: DailyFormData;
  entry: DailyEntry;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Entry Edit Karo">
        <EditEntryForm data={data} entry={entry} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function SetBankBalanceModal({
  date,
  opening,
}: {
  date: string;
  opening: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Bank Balance Set Karo
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Bank Balance Set Karo">
        <SetBankBalanceForm date={date} opening={opening} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}
