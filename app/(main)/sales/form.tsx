// New Bill form (Brief section 3, module 03). Client component: live
// totals, per-line stock warnings, quick "add new party". The server
// action re-validates everything (party, rows, stock, amounts) before
// writing anything, so this client-side math is display only.
// Shown inside a large Modal on /sales — see NewBillModal below.

"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createInvoiceAction, updateInvoiceAction, type CreateInvoiceState } from "@/app/actions/invoices";
import { quickAddPartyAction } from "@/app/actions/parties";
import { formatRs, todayISO } from "@/lib/money";
import type { Party, Product } from "@/lib/types";
import { Modal } from "@/components/modal";
import { SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { btnPrimary, btnSecondary, inputCls, labelCls } from "@/components/form-styles";

const initialState: CreateInvoiceState = { ok: false, message: "" };

interface Row {
  key: number;
  productId: string;
  qty: string;
  /** Purchase value per unit (Rs.), typed on the bill. */
  purchaseValue: string;
  /** Sale rate per unit (Rs.), typed on the bill. */
  rate: string;
}

/** A vendor the bill can be linked to. Kept minimal on purpose:
 *  the form only needs an id and a display name. */
export interface VendorOption {
  id: string;
  name: string;
  company?: string | null;
  phone?: string | null;
}

export interface BillFormData {
  parties: Party[];
  products: Product[];
  /** productId -> available qty */
  stock: Record<string, number>;
  /** partyId -> current remaining balance (paisa) */
  balances: Record<string, number>;
  nextInvoiceNo: string;
  /** Vendors to offer on the bill. Optional: until the backend
   *  exposes vendors, the bill form just offers "No vendor". */
  vendors?: VendorOption[];
}

/** Existing bill being edited: the form opens pre-filled and
 *  saves through updateInvoiceAction (invoice number kept). */
export interface BillEditInitial {
  invoiceId: string;
  invoiceNo: string;
  date: string;
  partyId: string;
  vendorId: string;
  vendorRef: string;
  /** Paid amount in rupees, as typed. */
  paid: string;
  items: { productId: string; qty: string; purchaseValue: string; rate: string }[];
}

export function NewBillForm({
  data,
  onCancel,
  edit,
}: {
  data: BillFormData;
  onCancel?: () => void;
  edit?: BillEditInitial;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    edit ? updateInvoiceAction : createInvoiceAction,
    initialState,
  );
  const guardSubmit = useSubmitGuard(pending);
  const [parties, setParties] = useState<Party[]>(data.parties);
  const [partyFilter, setPartyFilter] = useState("");
  const [partyId, setPartyId] = useState(edit?.partyId ?? "");
  const [rows, setRows] = useState<Row[]>(
    edit && edit.items.length > 0
      ? edit.items.map((it, i) => ({ key: i + 1, ...it }))
      : [{ key: 1, productId: "", qty: "", purchaseValue: "", rate: "" }],
  );
  const [paid, setPaid] = useState(edit?.paid ?? "0");
  const [vendorId, setVendorId] = useState(edit?.vendorId ?? "");
  const [vendorRef, setVendorRef] = useState(edit?.vendorRef ?? "");
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickPhone, setQuickPhone] = useState("");
  const [quickOpening, setQuickOpening] = useState("0");
  const [quickMsg, setQuickMsg] = useState("");
  const [quickPending, setQuickPending] = useState(false);
  const keyRef = useRef(edit ? edit.items.length + 1 : 2);

  // After a successful save, go to the bill (Save & Print) or back to
  // the list with a confirmation (Save).
  const editId = edit?.invoiceId;
  useEffect(() => {
    if (!state.ok || !state.invoiceId) return;
    if (editId) {
      router.push(`/sales/${state.invoiceId}`);
      router.refresh();
      return;
    }
    if (state.intent === "print") {
      router.push(`/sales/${state.invoiceId}`);
    } else {
      router.push(`/sales?saved=${state.invoiceId}`);
    }
  }, [state, router, editId]);

  const filteredParties = useMemo(() => {
    const q = partyFilter.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q),
    );
  }, [parties, partyFilter]);

  const productById = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of data.products) m.set(p.id, p);
    return m;
  }, [data.products]);

  // A row with no product contributes 0 to every total — its
  // quantity / purchase value / rate inputs are disabled, so the
  // user cannot type a phantom bill line (video: qty 23 + rate
  // 6888 with no product showed Rs. 158,424).
  const lineTotals = rows.map((r) => {
    if (!r.productId) return 0;
    const qty = Number(r.qty);
    const rate = Number(r.rate);
    if (!Number.isFinite(qty) || !Number.isFinite(rate) || qty <= 0 || rate < 0) return 0;
    return Math.round(qty * rate * 100); // paisa
  });
  const lineCosts = rows.map((r) => {
    if (!r.productId) return 0;
    const qty = Number(r.qty);
    const purchaseValue = Number(r.purchaseValue);
    if (!Number.isFinite(qty) || !Number.isFinite(purchaseValue) || qty <= 0 || purchaseValue < 0)
      return 0;
    return Math.round(qty * purchaseValue * 100); // paisa
  });
  const lineProfits = lineTotals.map((total, i) => total - lineCosts[i]);
  const newBill = lineTotals.reduce((s, v) => s + v, 0);
  const previousBalance = partyId ? (data.balances[partyId] ?? 0) : 0;
  const totalBalance = previousBalance + newBill;
  const paidPaisa = Math.round((Number(paid) || 0) * 100);
  const remaining = totalBalance - paidPaisa;

  const stockWarnings = rows.map((r) => {
    if (!r.productId) return "";
    const qty = Number(r.qty);
    if (!Number.isFinite(qty) || qty <= 0) return "";
    const available = data.stock[r.productId] ?? 0;
    if (qty > available) {
      const p = productById.get(r.productId);
      return `Only ${available} ${p?.unit ?? ""} available`;
    }
    return "";
  });
  const hasStockError = stockWarnings.some((w) => w !== "");

  function setRow(key: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function pickProduct(key: number, productId: string) {
    // Picking a product only enables the row. Nothing is auto-filled:
    // products carry no rates any more, so both the purchase value
    // and the sale rate are typed fresh on every bill.
    setRow(key, { productId });
  }

  async function handleQuickAdd() {
    setQuickMsg("");
    setQuickPending(true);
    const fd = new FormData();
    fd.append("name", quickName);
    fd.append("phone", quickPhone);
    fd.append("opening_balance", quickOpening);
    const res = await quickAddPartyAction(fd);
    setQuickPending(false);
    if (!res.ok || !res.partyId) {
      setQuickMsg(res.message);
      return;
    }
    const opening = Math.round((Number(quickOpening) || 0) * 100);
    setParties((ps) => [
      ...ps,
      {
        id: res.partyId!,
        name: quickName.trim(),
        phone: quickPhone.trim(),
        address: "",
        opening_balance: opening,
        city: "",
        notes: "",
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ]);
    setPartyId(res.partyId);
    setQuickName("");
    setQuickPhone("");
    setQuickOpening("0");
    setShowQuickAdd(false);
    setQuickMsg(res.message);
  }

  const itemsJson = JSON.stringify(
    rows
      .filter((r) => r.productId !== "")
      .map((r) => ({
        product_id: r.productId,
        qty: r.qty,
        rate: r.rate,
        purchase_value: r.purchaseValue,
      })),
  );

  return (
    <form action={formAction} onSubmit={guardSubmit}>
      <input type="hidden" name="party_id" value={partyId} />
      <input type="hidden" name="vendor_id" value={vendorId} />
      <input type="hidden" name="vendor_reference" value={vendorRef} />
      <input type="hidden" name="items_json" value={itemsJson} />
      {edit && <input type="hidden" name="invoice_id" value={edit.invoiceId} />}

      {/* Header: invoice no., date, party */}
      <section className="rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelCls}>
            Invoice No. (auto)
            <input value={edit ? edit.invoiceNo : data.nextInvoiceNo} readOnly className={`${inputCls} bg-gray-100`} />
          </label>
          <label className={labelCls}>
            Date *
            <input name="date" type="date" required defaultValue={edit ? edit.date : todayISO()} className={inputCls} />
          </label>
          <div className="flex flex-col gap-1 text-sm font-semibold text-black">
            Party *
            <input
              type="search"
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              placeholder="Search party…"
              className={inputCls}
            />
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              required
              className={inputCls}
            >
              <option value="" disabled>
                Select party
              </option>
              {filteredParties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` — ${p.phone}` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowQuickAdd((v) => !v)}
              className="self-start text-xs font-semibold text-[#023f30] underline"
            >
              {showQuickAdd ? "Hide add party" : "+ Add new party"}
            </button>
          </div>
        </div>

        {/* Vendor (optional): which supplier this bill's goods were
            bought from, and the supplier's own reference for it. */}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={labelCls}>
            Vendor (optional)
            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className={inputCls}
            >
              <option value="">No vendor</option>
              {(data.vendors ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.company ? ` — ${v.company}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Vendor Reference
            <input
              value={vendorRef}
              onChange={(e) => setVendorRef(e.target.value)}
              className={inputCls}
              placeholder="Optional — e.g. supplier bill no."
            />
          </label>
        </div>

        {showQuickAdd && (
          <div className="mt-4 grid grid-cols-1 gap-3 rounded border border-[#cfe3d8] bg-[#e9f4ec] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className={labelCls}>
              Party Name *
              <input value={quickName} onChange={(e) => setQuickName(e.target.value)} className={inputCls} placeholder="e.g. Ali Traders" />
            </label>
            <label className={labelCls}>
              Phone
              <input value={quickPhone} onChange={(e) => setQuickPhone(e.target.value)} className={inputCls} />
            </label>
            <label className={labelCls}>
              Opening Balance (Rs.)
              <input
                value={quickOpening}
                onChange={(e) => setQuickOpening(e.target.value)}
                type="number"
                min="0"
                step="0.01"
                className={inputCls}
              />
            </label>
            <div className="flex items-end justify-end">
              <button type="button" onClick={handleQuickAdd} disabled={quickPending} className={btnPrimary}>
                {quickPending ? "Adding…" : "Add Party"}
              </button>
            </div>
          </div>
        )}
        {quickMsg && <p className="mt-2 text-sm text-gray-700">{quickMsg}</p>}
      </section>

      {/* Items grid */}
      <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold text-black">Items</h2>
        <div className="mt-3 flex flex-col gap-3">
          {rows.map((row, i) => {
            const p = productById.get(row.productId);
            const available = row.productId ? (data.stock[row.productId] ?? 0) : null;
            // Until a product is picked, the row takes no input at all.
            const noProduct = row.productId === "";
            return (
              <div key={row.key} className="grid grid-cols-1 gap-2 rounded border border-[#cfe3d8] p-3 sm:grid-cols-12 sm:items-end">
                <label className={`${labelCls} sm:col-span-4`}>
                  Product *
                  <select
                    value={row.productId}
                    onChange={(e) => pickProduct(row.key, e.target.value)}
                    required
                    className={inputCls}
                  >
                    <option value="" disabled>
                      Select product
                    </option>
                    {data.products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name}
                        {prod.code ? ` (${prod.code})` : ""} — {prod.unit}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="sm:col-span-2">
                  <p className="text-sm font-semibold text-black">Available</p>
                  <p className="mt-2 text-sm">
                    {available === null ? "—" : `${available.toLocaleString("en-US")} ${p?.unit ?? ""}`}
                  </p>
                </div>
                <label className={`${labelCls} sm:col-span-2`}>
                  Quantity *
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    disabled={noProduct}
                    value={row.qty}
                    onChange={(e) => setRow(row.key, { qty: e.target.value })}
                    className={`${inputCls} disabled:bg-gray-100 disabled:text-gray-400`}
                    placeholder="0"
                  />
                </label>
                <label className={`${labelCls} sm:col-span-2`}>
                  Purchase value (per unit, Rs.) *
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    disabled={noProduct}
                    value={row.purchaseValue}
                    onChange={(e) => setRow(row.key, { purchaseValue: e.target.value })}
                    className={`${inputCls} disabled:bg-gray-100 disabled:text-gray-400`}
                    placeholder="0"
                  />
                </label>
                <label className={`${labelCls} sm:col-span-2`}>
                  Sale rate (per unit, Rs.) *
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    disabled={noProduct}
                    value={row.rate}
                    onChange={(e) => setRow(row.key, { rate: e.target.value })}
                    className={`${inputCls} disabled:bg-gray-100 disabled:text-gray-400`}
                    placeholder="0"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-gray-100 pt-2 text-sm sm:col-span-12">
                  <span>
                    Line total: <span className="font-semibold text-black">{formatRs(lineTotals[i])}</span>
                  </span>
                  <span>
                    Line cost: <span className="font-semibold text-black">{formatRs(lineCosts[i])}</span>
                  </span>
                  <span>
                    Line profit: <span className="font-semibold text-black">{formatRs(lineProfits[i])}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
                    disabled={rows.length === 1}
                    className="ml-auto rounded border border-red-300 bg-white px-2 py-1.5 text-xs text-red-700 hover:bg-red-50 disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
                {stockWarnings[i] && (
                  <p className="text-sm font-semibold text-red-700 sm:col-span-12">
                    {stockWarnings[i]} — reduce the quantity to save this bill.
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const key = keyRef.current++;
            setRows((rs) => [...rs, { key, productId: "", qty: "", purchaseValue: "", rate: "" }]);
          }}
          className="mt-3 rounded border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-black hover:bg-gray-100"
        >
          + Add Row
        </button>
      </section>

      {/* Totals */}
      <section className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5">
        <h2 className="text-lg font-bold text-black">Totals</h2>
        <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between border-b border-gray-100 py-1">
            <dt>New Bill</dt>
            <dd className="font-semibold text-black">{formatRs(newBill)}</dd>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-1">
            <dt>Previous Balance</dt>
            <dd className="font-semibold text-black">{formatRs(previousBalance)}</dd>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-1">
            <dt>Total Balance</dt>
            <dd className="font-semibold text-black">{formatRs(totalBalance)}</dd>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-1">
            <dt>
              <label htmlFor="paid_amount" className="font-semibold">
                Paid Amount (Rs.)
              </label>
            </dt>
            <dd>
              <input
                id="paid_amount"
                name="paid_amount"
                type="number"
                min="0"
                step="0.01"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                className={`${inputCls} w-32 text-right`}
              />
            </dd>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-1">
            <dt>Remaining Balance</dt>
            <dd className="font-semibold text-black">
              {remaining < 0 ? `Credit ${formatRs(-remaining)}` : formatRs(remaining)}
            </dd>
          </div>
        </dl>
        {remaining < 0 && (
          <p className="mt-2 text-sm text-gray-700">
            Paid is more than the total balance — the extra {formatRs(-remaining)} is kept as a
            credit balance for this party.
          </p>
        )}
      </section>

      {/* Actions */}
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        {edit ? (
          <SubmitButton disabled={hasStockError} className={btnPrimary} pendingLabel="Saving…">
            Save Changes
          </SubmitButton>
        ) : (
          <>
            <SubmitButton name="intent" value="save" disabled={hasStockError} className={btnPrimary} pendingLabel="Saving…">
              Save
            </SubmitButton>
            <SubmitButton name="intent" value="print" disabled={hasStockError} className={btnPrimary} pendingLabel="Saving…">
              Save &amp; Print
            </SubmitButton>
          </>
        )}
        <button type="button" onClick={() => (onCancel ? onCancel() : router.push("/sales"))} className={btnSecondary}>
          Cancel
        </button>
      </div>
      {hasStockError && (
        <p className="mt-3 text-sm font-semibold text-red-700">
          Fix the quantities above — a bill cannot sell more than the available stock.
        </p>
      )}
      {state.message && (
        <p
          className={`mt-3 rounded border px-3 py-2 text-sm ${
            state.ok
              ? "border-green-300 bg-green-50 text-green-900"
              : "border-red-300 bg-red-50 text-red-800"
          }`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

export function NewBillModal({ data }: { data: BillFormData }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + New Bill
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="New Bill" size="lg">
        {data.products.length === 0 ? (
          <p className="text-sm text-gray-700">
            No active products with stock yet. Add a product and Stock In first, then create a
            bill.
          </p>
        ) : (
          <NewBillForm data={data} onCancel={() => setOpen(false)} />
        )}
      </Modal>
    </>
  );
}

export function EditBillModal({
  data,
  edit,
  buttonClassName,
}: {
  data: BillFormData;
  edit: BillEditInitial;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonClassName ?? btnPrimary}
      >
        Edit Bill
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit Bill ${edit.invoiceNo}`} size="lg">
        <NewBillForm data={data} edit={edit} onCancel={() => setOpen(false)} />
      </Modal>
    </>
  );
}
