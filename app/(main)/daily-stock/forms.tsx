// Daily Stock page forms (client components). Every entry is a
// modal, every Save disables while saving, and every entry made
// here carries Edit + Delete — the same discipline as the rest
// of the app. Labels are Roman Urdu, like the Daily page.

"use client";

import { useActionState, useState } from "react";
import {
  addDailyStockDetailAction,
  addDailyStockEntryAction,
  addDailyStockItemAction,
  deleteDailyStockDetailAction,
  deleteDailyStockEntryAction,
  updateDailyStockDetailAction,
  updateDailyStockEntryAction,
} from "@/app/actions/daily-stock";
import type { ActionState } from "@/app/actions/products";
import type { DailyStockDetail, Product, StockMovement } from "@/lib/types";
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

export interface DailyStockFormData {
  products: Product[];
  date: string;
}

function StockEntryFields({
  data,
  entry,
  direction,
}: {
  data: DailyStockFormData;
  entry?: StockMovement;
  direction: "in" | "out";
}) {
  const active = data.products.filter((p) => p.is_active);
  const entryQty = entry ? (entry.qty_out > 0 ? entry.qty_out : entry.qty_in) : "";
  return (
    <>
      <input type="hidden" name="direction" value={direction} />
      <label className={`${labelCls} sm:col-span-2`}>
        Item *
        {entry ? (
          <>
            <input type="hidden" name="product_id" value={entry.product_id} />
            <input
              disabled
              value={data.products.find((p) => p.id === entry.product_id)?.name ?? ""}
              className={`${inputCls} bg-gray-50`}
            />
          </>
        ) : (
          <select name="product_id" required defaultValue="" className={inputCls}>
            <option value="" disabled>
              — Item select karo —
            </option>
            {active.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.unit})
              </option>
            ))}
          </select>
        )}
      </label>
      <label className={labelCls}>
        Quantity *
        <input
          name="quantity"
          type="number"
          min="0"
          step="any"
          required
          defaultValue={entryQty}
          className={inputCls}
          placeholder="e.g. 50"
        />
      </label>
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={entry?.date ?? data.date} className={inputCls} />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Note
        <input
          name="remarks"
          defaultValue={entry?.remarks ?? ""}
          className={inputCls}
          placeholder={
            direction === "in"
              ? "Optional — e.g. cheeni aayi, supplier se"
              : "Optional — e.g. production mein gaya"
          }
        />
      </label>
    </>
  );
}

export function StockEntryModal({
  data,
  direction,
}: {
  data: DailyStockFormData;
  direction: "in" | "out";
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(addDailyStockEntryAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  const [closedFor, setClosedFor] = useState<ActionState | null>(null);
  if (state.ok && closedFor !== state) {
    setClosedFor(state);
    setOpen(false);
  }
  const title = direction === "in" ? "Stock In — Aaya" : "Stock Out — Gaya";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        {direction === "in" ? "+ Stock In" : "− Stock Out"}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <StockEntryFields data={data} direction={direction} />
          <div className="flex items-end justify-end sm:col-span-2">
            <SubmitButton className={btnPrimary} pendingLabel="Save ho raha hai…">
              Save Karo
            </SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <Message state={state} />
          </div>
        </form>
      </Modal>
    </>
  );
}

export function EditStockEntryModal({
  data,
  entry,
}: {
  data: DailyStockFormData;
  entry: StockMovement;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateDailyStockEntryAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  const [closedFor, setClosedFor] = useState<ActionState | null>(null);
  if (state.ok && closedFor !== state) {
    setClosedFor(state);
    setOpen(false);
  }
  const direction = entry.qty_out > 0 ? "out" : "in";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={direction === "in" ? "Stock In Edit Karo" : "Stock Out Edit Karo"}>
        <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={entry.id} />
          <StockEntryFields data={data} entry={entry} direction={direction} />
          <div className="flex items-end justify-end sm:col-span-2">
            <SubmitButton className={btnPrimary} pendingLabel="Save ho raha hai…">
              Changes Save Karo
            </SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <Message state={state} />
          </div>
        </form>
      </Modal>
    </>
  );
}

export function DeleteStockEntryButton({
  entryId,
  date,
  label,
}: {
  entryId: string;
  date: string;
  label: string;
}) {
  return (
    <form action={deleteDailyStockEntryAction}>
      <input type="hidden" name="id" value={entryId} />
      <input type="hidden" name="date" value={date} />
      <ConfirmSubmitButton
        confirmMessage={`Ye entry (${label}) delete kar dein? Stock ka asar wapas ho jayega.`}
        className={btnDangerSm}
      >
        Delete
      </ConfirmSubmitButton>
    </form>
  );
}

export function AddItemModal({ data }: { data: DailyStockFormData }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(addDailyStockItemAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  const [closedFor, setClosedFor] = useState<ActionState | null>(null);
  if (state.ok && closedFor !== state) {
    setClosedFor(state);
    setOpen(false);
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Naya Item
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Naya Item Register Mein Add Karo">
        <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input type="hidden" name="date" value={data.date} />
          <label className={`${labelCls} sm:col-span-2`}>
            Item ka Naam *
            <input name="name" required className={inputCls} placeholder="e.g. Cheeni, Wrapper, Dabba" />
          </label>
          <label className={labelCls}>
            Unit
            <select name="unit" defaultValue="pcs" className={inputCls}>
              <option value="pcs">pcs</option>
              <option value="kg">kg</option>
              <option value="bag">bag</option>
              <option value="carton">carton</option>
              <option value="litre">litre</option>
            </select>
          </label>
          <label className={labelCls}>
            Opening Balance (aaj kitna hai)
            <input name="opening_stock" type="number" min="0" step="any" defaultValue="0" className={inputCls} />
          </label>
          <div className="flex items-end justify-end sm:col-span-2">
            <SubmitButton className={btnPrimary} pendingLabel="Save ho raha hai…">
              Item Save Karo
            </SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <Message state={state} />
          </div>
        </form>
      </Modal>
    </>
  );
}

function DetailFields({ date, detail }: { date: string; detail?: DailyStockDetail }) {
  return (
    <>
      <label className={labelCls}>
        Cheez ka Naam *
        <input
          name="item_name"
          required
          defaultValue={detail?.item_name ?? ""}
          className={inputCls}
          placeholder="e.g. Wrapper, Dabba, Carton, Cheeni"
        />
      </label>
      <label className={labelCls}>
        Kitna Aaya
        <input
          name="qty_text"
          defaultValue={detail?.qty_text ?? ""}
          className={inputCls}
          placeholder="e.g. 50 carton, 10 kg"
        />
      </label>
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={detail?.date ?? date} className={inputCls} />
      </label>
      <label className={labelCls}>
        Kidhar Gaya / Note
        <input
          name="note"
          defaultValue={detail?.note ?? ""}
          className={inputCls}
          placeholder="e.g. store mein rakha, production ko diya"
        />
      </label>
    </>
  );
}

export function AddDetailModal({ date }: { date: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(addDailyStockDetailAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  const [closedFor, setClosedFor] = useState<ActionState | null>(null);
  if (state.ok && closedFor !== state) {
    setClosedFor(state);
    setOpen(false);
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Detail Likho
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Aaj Factory Mein Kya Aaya — Detail Likho">
        <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailFields date={date} />
          <div className="flex items-end justify-end sm:col-span-2">
            <SubmitButton className={btnPrimary} pendingLabel="Save ho raha hai…">
              Detail Save Karo
            </SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <Message state={state} />
          </div>
        </form>
      </Modal>
    </>
  );
}

export function EditDetailModal({ date, detail }: { date: string; detail: DailyStockDetail }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateDailyStockDetailAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  const [closedFor, setClosedFor] = useState<ActionState | null>(null);
  if (state.ok && closedFor !== state) {
    setClosedFor(state);
    setOpen(false);
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Detail Edit Karo">
        <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={detail.id} />
          <DetailFields date={date} detail={detail} />
          <div className="flex items-end justify-end sm:col-span-2">
            <SubmitButton className={btnPrimary} pendingLabel="Save ho raha hai…">
              Changes Save Karo
            </SubmitButton>
          </div>
          <div className="sm:col-span-2">
            <Message state={state} />
          </div>
        </form>
      </Modal>
    </>
  );
}

export function DeleteDetailButton({
  detailId,
  date,
  label,
}: {
  detailId: string;
  date: string;
  label: string;
}) {
  return (
    <form action={deleteDailyStockDetailAction}>
      <input type="hidden" name="id" value={detailId} />
      <input type="hidden" name="date" value={date} />
      <ConfirmSubmitButton
        confirmMessage={`Ye detail (${label}) delete kar dein?`}
        className={btnDangerSm}
      >
        Delete
      </ConfirmSubmitButton>
    </form>
  );
}

export function PrintRegisterButton() {
  return (
    <button type="button" onClick={() => window.print()} className={btnPrimary}>
      Print Karo
    </button>
  );
}
