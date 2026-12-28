"use client";

import { useActionState, useState, type ReactNode } from "react";
import { BillingChoiceField } from "@/components/customers/BillingChoiceField";
import type { BillingChoice } from "@/lib/customers/billing";
import { districts, matchingLocation, thanas } from "@/lib/attara/delivery";
import { epsProductTotal, type EpsShippingAddress } from "@/lib/orders/eps-product-checkout";
import { inputStyle, LocationField } from "./LocationField";

export type OrderState = { error?: string; preview?: { total: string; quantity: number; delivery: string } };
type Props = {
  product: ReactNode; unitPrice: number | null; quantity: number; available: number;
  contact: { name: string; phone: string }; addresses: EpsShippingAddress[];
  billing?: BillingChoice; local: boolean; testMode: boolean;
  action: (state: OrderState, form: FormData) => Promise<OrderState>;
};

const money = (amount: string) => "BDT " + new Intl.NumberFormat("en-BD", { minimumFractionDigits: 2 }).format(Number(amount));
const card = "rounded-2xl border border-[#d8ded8] bg-white p-5 shadow-sm sm:p-6";

function NewAddress({ contact }: Pick<Props, "contact">) {
  const [recipient, setRecipient] = useState(contact.name);
  const [phone, setPhone] = useState(contact.phone);
  const [street, setStreet] = useState("");
  const [district, setDistrict] = useState("");
  const [thana, setThana] = useState("");
  const city = matchingLocation(districts, district);
  return <div className="mt-4 grid gap-4 sm:grid-cols-2">
    <label className="text-sm font-semibold">Recipient name
      <input className={inputStyle} name="recipient" autoComplete="shipping name" required maxLength={160}
        value={recipient} onChange={event => setRecipient(event.target.value)} />
    </label>
    <label className="text-sm font-semibold">Phone number
      <input className={inputStyle} name="phone" type="tel" autoComplete="shipping tel" required maxLength={40}
        value={phone} onChange={event => setPhone(event.target.value)} placeholder="01XXXXXXXXX" />
    </label>
    <LocationField label="District" name="district" options={districts} value={district} onChange={next => {
      if (city !== matchingLocation(districts, next)) setThana("");
      setDistrict(next);
    }} />
    <LocationField label="Thana" name="thana" value={thana} onChange={setThana} options={thanas(city ?? "")} />
    <label className="text-sm font-semibold sm:col-span-2">Area &amp; address
      <textarea className={inputStyle + " block resize-y"} rows={2} name="address" autoComplete="shipping street-address"
        placeholder="House, road, village, bazar or nearby landmark" required maxLength={240}
        value={street} onChange={event => setStreet(event.target.value)} />
    </label>
  </div>;
}

export function OrderForm({ product, unitPrice, quantity, available, contact, addresses, billing, local, testMode, action }: Props) {
  const [state, submit, pending] = useActionState(action, {});
  const [qty, setQty] = useState(String(quantity));
  const [selected, setSelected] = useState(addresses.find(a => a.is_default_shipping)?.id ?? addresses[0]?.id ?? "new");
  const address = addresses.find(a => a.id === selected);
  const count = Number(qty);
  const total = count <= available && /^[1-9][0-9]?$/.test(qty) ? epsProductTotal(unitPrice, count) : null;
  if (state.preview) return <section className={card}>
    {product}
    <div className="my-4 flex flex-wrap justify-between gap-2 border-y border-[#e3e9e4] py-4">
      <span>Quantity · {state.preview.quantity}</span><strong>{money(state.preview.total)}</strong>
    </div>
    <h2 className="font-semibold">Default shipping address saved</h2>
    <p className="mt-1 text-sm text-[#42594f]">{state.preview.delivery}</p>
    <div className="mt-6 rounded-xl bg-[#123d31] p-5 text-white">
      <h2 className="font-semibold">Local preview · EPS is off</h2>
      <p className="mt-2 text-sm leading-6">The next step is EPS payment. No order was placed, no stock was reserved and no money was taken.</p>
    </div>
  </section>;
  return <form data-checkout-review action={submit} className="space-y-4" aria-busy={pending}>
    <fieldset className="min-w-0 space-y-4" disabled={pending}>
    <section className={card}>
      {product}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e3e9e4] pt-4">
        <div className="flex items-center gap-3">
          <label htmlFor="attara-qty" className="text-sm font-semibold">Quantity</label>
          <div className="flex items-center rounded-lg border border-[#bdcac4]">
            <button type="button" aria-label="Decrease quantity" disabled={count <= 1 || pending} onClick={() => setQty(String(count - 1))}
              className="size-10 cursor-pointer text-xl disabled:opacity-30">−</button>
            <input id="attara-qty" name="quantity" required inputMode="numeric" pattern="[1-9][0-9]?" maxLength={2} value={qty}
              className="w-10 text-center font-semibold" onChange={event => setQty(event.target.value.replace(/\D/g,""))} />
            <button type="button" aria-label="Increase quantity" disabled={count >= available || pending} onClick={() => setQty(String(count + 1))}
              className="size-10 cursor-pointer text-xl disabled:opacity-30">+</button>
          </div>
        </div>
        <strong aria-live="polite" className="text-lg">{total ? money(total) : "Choose 1–" + available}</strong>
      </div>
    </section>
    <section className={card}>
      <h2 className="font-serif text-2xl">Shipping address</h2>
      {!!addresses.length ? <label className="mt-3 block text-sm font-semibold">Deliver to
        <select className={inputStyle} name="address_id" value={selected} onChange={event => setSelected(event.target.value)}>
          {addresses.map(a => <option key={a.id} value={a.id}>{a.recipient_name} · {a.address_line_1} · {a.city}{a.is_default_shipping ? " (Default)" : ""}</option>)}
          <option value="new">Add a new address</option>
        </select>
      </label> : <input type="hidden" name="address_id" value="new" />}
      {address ? <p className="mt-3 text-sm leading-6">{address.recipient_name} · {address.phone}<br />
        {[address.address_line_1, address.address_line_2, address.city, address.postal_code].filter(Boolean).join(", ")}</p>
        : <NewAddress contact={contact} />}
      {!address?.is_default_shipping && <p className="mt-3 text-sm text-[#53675e]">This will be your default shipping address.</p>}
    </section>
    <BillingChoiceField choice={billing} />
    </fieldset>
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state.error}</p>}
    {local && <p className="text-center text-sm">Local preview only. No order or payment will be made.</p>}
    <button disabled={pending || !total} className="w-full cursor-pointer rounded-lg bg-[#153c31] px-4 py-3.5 font-semibold text-white hover:bg-[#245544] disabled:opacity-50">
      {pending ? "Please wait…" : local ? "Save & preview EPS step" : testMode ? "Continue to EPS test payment" : "Continue to EPS payment"}
    </button>
  </form>;
}
