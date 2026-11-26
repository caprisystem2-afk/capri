// Stock forms (client components). Each form posts to a server action
// and shows the confirmation message the action returns.
// Money fields are typed in rupees by the user; actions convert to paisa.

"use client";

import { useActionState } from "react";
import { addProductAction, updateProductAction, type ActionState } from "@/app/actions/products";
import { adjustStockAction, stockInAction } from "@/app/actions/stock";
import { todayISO } from "@/lib/money";
import type { Product } from "@/lib/types";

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

export function AddProductForm() {
  const [state, formAction, pending] = useActionState(addProductAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
        Purchase Rate (Rs.) *
        <input name="purchase_rate" type="number" min="0" step="0.01" required className={inputCls} />
      </label>
      <label className={labelCls}>
        Sale Rate (Rs.) *
        <input name="sale_rate" type="number" min="0" step="0.01" required className={inputCls} />
      </label>
      <label className={labelCls}>
        Opening Stock
        <input name="opening_stock" type="number" min="0" step="any" defaultValue="0" className={inputCls} />
      </label>
      <label className={labelCls}>
        Low-Stock Level
        <input name="low_stock_level" type="number" min="0" step="any" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Add Product"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <Message state={state} />
      </div>
    </form>
  );
}

export function StockInForm({ products }: { products: Product[] }) {
  const [state, formAction, pending] = useActionState(stockInAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
      <label className={labelCls}>
        Purchase Rate (Rs.)
        <input
          name="purchase_rate"
          type="number"
          min="0"
          step="0.01"
          className={inputCls}
          placeholder="Defaults to product rate"
        />
      </label>
      <label className={`${labelCls} sm:col-span-2`}>
        Remarks
        <input name="remarks" className={inputCls} placeholder="Optional" />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Add Stock"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Message state={state} />
      </div>
    </form>
  );
}

export function AdjustStockForm({ products }: { products: Product[] }) {
  const [state, formAction, pending] = useActionState(adjustStockAction, initialState);
  return (
    <form action={formAction} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
      <div className="flex items-end">
        <button type="submit" disabled={pending} className={btnCls}>
          {pending ? "Saving…" : "Adjust Stock"}
        </button>
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Message state={state} />
      </div>
    </form>
  );
}

export function EditProductForm({ product }: { product: Product }) {
  const [state, formAction, pending] = useActionState(updateProductAction, initialState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={product.id} />
      <label className="flex flex-col gap-1 text-xs font-semibold text-black">
        Name
        <input name="name" required defaultValue={product.name} className={`${inputCls} w-40`} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-black">
        Unit
        <select name="unit" required defaultValue={product.unit} className={`${inputCls} w-24`}>
          <option value="pcs">pcs</option>
          <option value="kg">kg</option>
          <option value="bag">bag</option>
          <option value="carton">carton</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-black">
        Purchase Rate (Rs.)
        <input
          name="purchase_rate"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={product.purchase_rate / 100}
          className={`${inputCls} w-28`}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-black">
        Sale Rate (Rs.)
        <input
          name="sale_rate"
          type="number"
          min="0"
          step="0.01"
          required
          defaultValue={product.sale_rate / 100}
          className={`${inputCls} w-28`}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-black">
        Low-Stock Level
        <input
          name="low_stock_level"
          type="number"
          min="0"
          step="any"
          defaultValue={product.low_stock_level ?? ""}
          className={`${inputCls} w-24`}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-[#166534] px-3 py-2 text-sm font-semibold text-white hover:bg-[#14532d] disabled:opacity-60"
      >
        Save
      </button>
      {state.message && (
        <span className={`text-xs ${state.ok ? "text-green-800" : "text-red-700"}`}>{state.message}</span>
      )}
    </form>
  );
}
