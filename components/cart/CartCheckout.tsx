"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CartQuantityForm } from "./CartQuantityForm";
import { CheckoutConfirmation, type CheckoutAddress } from "./CheckoutConfirmation";

export type CartLine = {
  id: string;
  slug: string;
  name: string;
  sku: string;
  configuration?: string;
  quantity: number;
  lineTotal: number;
};

const currency = new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT", maximumFractionDigits: 2 });

export function CartCheckout({
  items, prepared = false, checkoutAction, updateAction, addresses, email, phone, eps, codEnabled, operationId, shippingForm, billing,
}: {
  items: CartLine[];
  prepared?: boolean;
  checkoutAction: (data: FormData) => Promise<void>;
  updateAction: (data: FormData) => Promise<void>;
  addresses: CheckoutAddress[];
  email: string;
  phone: string;
  eps: { testMode: boolean } | null;
  codEnabled: boolean;
  operationId: string;
  shippingForm: ReactNode;
  billing?: import("@/lib/customers/billing").BillingChoice;
}) {
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set(prepared ? items.map(item => item.id) : []));
  const selected = items.filter((item) => checkedIds.has(item.id));
  const total = selected.reduce((sum, item) => sum + item.lineTotal, 0);
  const allSelected = selected.length === items.length;

  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_24rem]">
      <section className="min-w-0 space-y-3" aria-label="Cart items">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold" aria-live="polite">{selected.length} of {items.length} items selected</p>
          {!prepared && <div className="flex flex-wrap gap-2">
            {!allSelected ? <button type="button" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold"
              onClick={() => setCheckedIds(new Set(items.map((item) => item.id)))}>Select all</button> : null}
            {selected.length ? <button type="button" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold"
              onClick={() => setCheckedIds(new Set())}>Clear selection</button> : null}
          </div>}
        </div>
        {items.map((item) => (
          <article key={item.id} className="flex items-start gap-3 rounded-2xl border bg-white p-4 sm:gap-4 sm:p-5">
            <label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center">
              <input type="checkbox" disabled={prepared} checked={checkedIds.has(item.id)}
                aria-label={`Select ${item.name}${item.configuration ? " (" + item.configuration + ")" : ""} for checkout`}
                className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onChange={(event) => {
                  const checked = event.target.checked;
                  setCheckedIds((previous) => {
                    const next = new Set(previous);
                    if (checked) next.add(item.id);
                    else next.delete(item.id);
                    return next;
                  });
                }} />
              <span aria-hidden="true" className="pointer-events-none grid h-7 w-7 place-items-center rounded-full border-2 border-slate-400 bg-white text-transparent transition peer-checked:border-emerald-700 peer-checked:bg-emerald-700 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-800 peer-focus-visible:ring-offset-2">✓</span>
            </label>
            <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-4">
              <div className="w-full [overflow-wrap:anywhere]">
                <Link href={`/products/${item.slug}`} className="text-lg font-bold text-slate-950">{item.name}</Link>
                {item.configuration ? <p className="mt-1 text-sm font-medium text-blue-700">{item.configuration}</p> : null}
                <p className="text-sm text-slate-500">{item.sku}</p>
              </div>
              {prepared ? <b>Quantity · {item.quantity}</b> : <CartQuantityForm action={updateAction} itemId={item.id} quantity={item.quantity} productName={item.name} />}
              <b>{currency.format(item.lineTotal)}</b>
            </div>
          </article>
        ))}
      </section>
      <aside className="rounded-2xl border bg-white p-5">
        <h2 className="text-xl font-bold">Order summary</h2>
        <p className="mt-4 flex justify-between gap-2">
          <span>Selected subtotal</span>
          <b aria-live="polite">{currency.format(total)}</b>
        </p>
        {!selected.length ? <p className="mt-2 text-sm text-slate-600">Select the items you want to order.</p> : null}
        {addresses.length ? (
          <CheckoutConfirmation prepared={prepared} billing={billing} action={checkoutAction} addresses={addresses} email={email} phone={phone}
            eps={eps} codEnabled={codEnabled} selectedItemIds={selected.map((item) => item.id)} operationId={operationId} total={total} />
        ) : shippingForm}
      </aside>
    </div>
  );
}
