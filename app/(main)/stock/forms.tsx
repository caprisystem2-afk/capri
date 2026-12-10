// Stock forms (client components). Each form posts to a server action
// and shows the confirmation message the action returns.
// Products carry no rates any more: Add / Edit Product take name,
// unit, code and low-stock level only, and the purchase / sale value
// of a bill line is typed on the bill itself.
// Shown inside a Modal — see the *Modal launchers at the bottom.

"use client";

import { useActionState, useEffect, useState } from "react";
import { addProductAction, updateProductAction, type ActionState } from "@/app/actions/products";
import {
  adjustStockAction,
  deleteStockMovementAction,
  stockInAction,
  updateStockMovementAction,
} from "@/app/actions/stock";
import {
  importStockExcelAction,
  type ImportStockResult,
} from "@/app/actions/stock-excel";
import { MAX_IMPORT_ROWS } from "@/lib/stock-excel";
import { todayISO } from "@/lib/money";
import type { Product, StockMovement } from "@/lib/types";
import { Modal } from "@/components/modal";
import { ConfirmSubmitButton, SubmitButton, useSubmitGuard } from "@/components/submit-button";
import { btnDangerSm, btnPrimary, btnSecondary, btnSecondarySm, inputCls, labelCls } from "@/components/form-styles";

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

export function AddProductForm({ onSuccess }: { onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(addProductAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        Product Name *
        <input name="name" required className={inputCls} placeholder="e.g. Item A" />
      </label>
      <label className={labelCls}>
        Unit *
        <select name="unit" required className={inputCls} defaultValue="pcs">
          <option value="pcs">pcs</option>
          <option value="kg">kg</option>
          <option value="bag">bag</option>
          <option value="carton">carton</option>
        </select>
      </label>
      <label className={labelCls}>
        Product Code
        <input name="code" className={inputCls} placeholder="Optional" />
      </label>
      <label className={labelCls}>
        Opening Stock
        <input name="opening_stock" type="number" min="0" step="any" defaultValue="0" className={inputCls} />
      </label>
      <label className={labelCls}>
        Low-Stock Level
        <input name="low_stock_level" type="number" min="0" step="any" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Add Product</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function StockInForm({ products, onSuccess }: { products: Product[]; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(stockInAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Product *
        <select name="product_id" required className={inputCls} defaultValue="">
          <option value="" disabled>
            Select product
          </option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.unit})
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Quantity *
        <input name="quantity" type="number" min="0" step="any" required className={inputCls} />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Remarks
        <input name="remarks" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Add Stock</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AdjustStockForm({ products, onSuccess }: { products: Product[]; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(adjustStockAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={todayISO()} className={inputCls} />
      </label>
      <label className={labelCls}>
        Product *
        <select name="product_id" required className={inputCls} defaultValue="">
          <option value="" disabled>
            Select product
          </option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.unit})
            </option>
          ))}
        </select>
      </label>
      <label className={labelCls}>
        Adjustment (+ adds, − removes) *
        <input
          name="adjustment"
          type="number"
          step="any"
          required
          className={inputCls}
          placeholder="e.g. 10 or -5"
        />
      </label>
      <label className={labelCls}>
        Reason *
        <input name="reason" required className={inputCls} placeholder="e.g. Damaged goods" />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Adjust Stock</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditProductForm({ product, onSuccess }: { product: Product; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(updateProductAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={product.id} />
      <label className={labelCls}>
        Name *
        <input name="name" required defaultValue={product.name} className={inputCls} />
      </label>
      <label className={labelCls}>
        Unit *
        <select name="unit" required defaultValue={product.unit} className={inputCls}>
          <option value="pcs">pcs</option>
          <option value="kg">kg</option>
          <option value="bag">bag</option>
          <option value="carton">carton</option>
        </select>
      </label>
      <label className={labelCls}>
        Low-Stock Level
        <input
          name="low_stock_level"
          type="number"
          min="0"
          step="any"
          defaultValue={product.low_stock_level ?? ""}
          className={inputCls}
        />
      </label>
      <div className="flex items-end justify-end sm:col-start-2">
        <SubmitButton className={btnPrimary} pendingLabel="Saving…">Save Changes</SubmitButton>
      </div>
      <div className="sm:col-span-2">
        <Message state={state} />
      </div>
    </form>
  );
}

const initialImportState: ImportStockResult = {
  ok: false,
  message: "",
  created: 0,
  updated: 0,
  skipped: 0,
  errors: [],
};

export function ImportExcelForm() {
  const [state, formAction, pending] = useActionState(
    importStockExcelAction,
    initialImportState,
  );
  const guardSubmit = useSubmitGuard(pending);
  return (
    <form action={formAction} onSubmit={guardSubmit} className="flex flex-col gap-3">
      <p className="text-sm text-gray-600">
        Import products from an Excel file.{" "}
        <a href="/api/stock/export" className="font-semibold text-[#023f30] underline">
          Download template
        </a>{" "}
        (the Export Excel file — on an empty system it has headings only).
      </p>
      <ul className="list-disc pl-5 text-sm text-gray-600">
        <li>
          A row updates an existing product when its Code matches a
          product&apos;s code. When the Code is blank, it matches by product
          name (exact name, upper/lower case does not matter). Otherwise a
          new product is created.
        </li>
        <li>
          An update changes name, unit and low-stock level only. It never
          changes opening stock or stock history.
        </li>
        <li>
          For a new product, Opening Stock is added as opening stock, the
          same as Add Product. Available Qty is ignored on import — stock
          only changes through Stock In and Adjust Stock.
        </li>
        <li>
          Columns are Code, Name, Unit, Available Qty, Opening Stock, Low
          Stock Level. A blank opening stock means 0, a blank low-stock
          level means no level. Old files with purchase and sale rate
          columns are still accepted — the rate columns are ignored.
        </li>
        <li>
          Files over 5 MB, or with more than {MAX_IMPORT_ROWS.toLocaleString("en-US")}{" "}
          product rows, are rejected. A row with a mistake is skipped and
          listed below; the rest still import.
        </li>
      </ul>
      <label className={labelCls}>
        Excel file (.xlsx or .xls) *
        <input
          name="file"
          type="file"
          accept=".xlsx,.xls"
          required
          className={inputCls}
        />
      </label>
      <div className="flex justify-end">
        <SubmitButton className={btnPrimary} pendingLabel="Importing…">Import</SubmitButton>
      </div>
      {state.message && (
        <div
          className={`rounded border px-3 py-2 text-sm ${
            state.ok
              ? "border-green-300 bg-green-50 text-green-900"
              : "border-red-300 bg-red-50 text-red-800"
          }`}
        >
          <p>{state.message}</p>
          {state.errors.length > 0 && (
            <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5">
              {state.errors.map((e, i) => (
                <li key={`${e.row}-${i}`}>
                  Row {e.row} — {e.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

export function ImportExcelModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondary}>
        Import Excel
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Import Excel">
        <ImportExcelForm />
      </Modal>
    </>
  );
}

export function AddProductModal() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        + Add Product
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add Product">
        <AddProductForm onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function StockInModal({ products }: { products: Product[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        Stock In
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Stock In">
        <StockInForm products={products} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function AdjustStockModal({ products }: { products: Product[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnPrimary}>
        Adjust Stock
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Stock Adjustment">
        <p className="mb-3 text-sm text-gray-600">
          Use only for corrections (damage, counting difference). Every adjustment needs a reason
          and is written to Stock History.
        </p>
        <AdjustStockForm products={products} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function EditProductModal({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit Product — ${product.name}`}>
        <EditProductForm product={product} onSuccess={() => setOpen(false)} />
      </Modal>
    </>
  );
}

/** Edit one manual stock entry (opening / Stock In / adjustment).
 *  Sale entries are never offered here — they belong to bills. */
function EditMovementForm({
  movement,
  productName,
  unit,
  onSuccess,
}: {
  movement: StockMovement;
  productName: string;
  unit: string;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateStockMovementAction, initialState);
  const guardSubmit = useSubmitGuard(pending);
  useEffect(() => {
    if (state.ok) onSuccess?.();
  }, [state.ok, onSuccess]);
  const signed = movement.qty_in - movement.qty_out;
  return (
    <form action={formAction} onSubmit={guardSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={movement.id} />
      <label className={labelCls}>
        Date *
        <input name="date" type="date" required defaultValue={movement.date} className={inputCls} />
      </label>
      {movement.type === "adjustment" ? (
        <label className={labelCls}>
          Adjustment ({unit}) *
          <input
            name="adjustment"
            type="number"
            step="any"
            required
            defaultValue={signed}
            className={inputCls}
            placeholder="e.g. 10 or -5"
          />
        </label>
      ) : (
        <label className={labelCls}>
          Quantity ({unit}) *
          <input
            name="quantity"
            type="number"
            min="0"
            step="any"
            required
            defaultValue={movement.qty_in}
            className={inputCls}
          />
        </label>
      )}
      <label className={`${labelCls} sm:col-span-2`}>
        {movement.type === "adjustment" ? "Reason *" : "Remarks"}
        <input
          name="remarks"
          defaultValue={movement.remarks}
          required={movement.type === "adjustment"}
          className={inputCls}
          placeholder={movement.type === "adjustment" ? "e.g. damaged stock" : "Optional"}
        />
      </label>
      <p className="text-sm text-gray-600 sm:col-span-2">
        Editing this entry recalculates the available stock of {productName} right away.
      </p>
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

export function EditMovementModal({
  movement,
  productName,
  unit,
}: {
  movement: StockMovement;
  productName: string;
  unit: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnSecondarySm}>
        Edit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Edit Stock Entry — ${productName}`}>
        <EditMovementForm
          movement={movement}
          productName={productName}
          unit={unit}
          onSuccess={() => setOpen(false)}
        />
      </Modal>
    </>
  );
}

export function DeleteMovementButton({
  movement,
  productName,
}: {
  movement: StockMovement;
  productName: string;
}) {
  const qty = movement.qty_in - movement.qty_out;
  return (
    <form action={deleteStockMovementAction}>
      <input type="hidden" name="id" value={movement.id} />
      <ConfirmSubmitButton
        confirmMessage={`Delete this stock entry (${qty > 0 ? "+" : ""}${qty} of ${productName}, ${movement.date})? Available stock will change right away.`}
        className={btnDangerSm}
      >
        Delete
      </ConfirmSubmitButton>
    </form>
  );
}
