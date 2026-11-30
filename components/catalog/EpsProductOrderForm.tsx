"use client";

import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";
import type { EpsProductCheckoutState } from "@/app/products/[slug]/eps-actions";
import { QuickShippingFields } from "@/components/orders/QuickShippingFields";
import { hasEpsShippingLocation, isValidCheckoutPhone } from "@/lib/orders/checkout-contact";
import type { EpsProductSelection, EpsShippingAddress } from "@/lib/orders/eps-product-checkout";
import { EpsCheckoutProgress } from "./EpsCheckoutProgress";

export type EpsProductOrderDetails = {
  operationId: string;
  signedIn: boolean;
  testMode: boolean;
  email: string;
  name: string;
  phone: string;
  addresses: EpsShippingAddress[];
};

export type EpsProductOrderAction = (
  state: EpsProductCheckoutState,
  form: FormData,
) => Promise<EpsProductCheckoutState>;

const fieldClass = "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-950";
export const epsProductFormId = "eps-product-checkout";

export function EpsProductOrderForm({ details, selection, total, action, express }: {
  details: EpsProductOrderDetails;
  selection: EpsProductSelection;
  total: string;
  action: EpsProductOrderAction;
  express?: "auto" | "review";
}) {
  const [operationId] = useState(details.operationId);
  const usableAddresses = details.addresses.filter(hasEpsShippingLocation);
  const [addressId, setAddressId] = useState(usableAddresses[0]?.id ?? "new");
  const address = usableAddresses.find((row) => row.id === addressId);
  const [phone, setPhone] = useState(() => (
    [address?.phone, details.phone].find((value) => value && isValidCheckoutPhone(value)) ?? ""
  ));
  const [state, submit, pending] = useActionState(action, {});
  const [returnedCheckout, setReturnedCheckout] = useState<EpsProductCheckoutState | null>(null);
  const checkoutUrl = state === returnedCheckout ? undefined : state.checkoutUrl;
  const busy = pending || Boolean(checkoutUrl);
  const billingEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(details.email.trim()) ? details.email.trim() : "";
  const needsPhone = ![address?.phone, details.phone].some((value) => value && isValidCheckoutPhone(value));
  const needsDetails = details.signedIn && (!address || needsPhone);
  const formRef = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  useEffect(() => {
    const form = formRef.current;
    if (express || !form) return;
    // A browser without the progress UI still receives the server redirect.
    const requestGatewayUrl = ({ formData }: FormDataEvent) => formData.set("show_gateway_progress", "1");
    form.addEventListener("formdata", requestGatewayUrl);
    return () => form.removeEventListener("formdata", requestGatewayUrl);
  }, [express]);
  useEffect(() => {
    if (!checkoutUrl) return;
    const restoreForm = (event: PageTransitionEvent) => {
      if (event.persisted) setReturnedCheckout(state);
    };
    window.addEventListener("pageshow", restoreForm);
    return () => window.removeEventListener("pageshow", restoreForm);
  }, [checkoutUrl, state]);
  useEffect(() => {
    if (express !== "auto" || !details.signedIn || needsDetails || started.current || !formRef.current) return;
    started.current = true;
    formRef.current.requestSubmit();
  }, [express, details.signedIn, needsDetails]);
  const displayTotal = new Intl.NumberFormat("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(total));

  return (
    <form ref={formRef} id={epsProductFormId} action={submit} className="mt-3 space-y-4 rounded-2xl border border-slate-300 bg-white p-4 text-slate-900">
      <input type="hidden" name="operation_id" value={operationId} />
      <input type="hidden" name="expected_total" value={total} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm">Total for {selection.quantity} {selection.quantity === 1 ? "unit" : "units"}</span>
        <strong className="text-lg">BDT {displayTotal}</strong>
      </div>
      {details.signedIn ? (
        <fieldset className="space-y-3" disabled={busy}>
          {usableAddresses.length ? (
            <label className="block text-sm font-semibold">
              Delivery address
              <select name="address_id" value={addressId} className={fieldClass} onChange={(event) => {
                const id = event.target.value;
                const selected = usableAddresses.find((row) => row.id === id);
                setAddressId(id);
                setPhone([selected?.phone, details.phone].find((value) => value && isValidCheckoutPhone(value)) ?? "");
              }}>
                {usableAddresses.map((row) => (
                  <option key={row.id} value={row.id}>
                    {[row.recipient_name, row.address_line_1, row.address_line_2, row.city, row.postal_code, row.country_code].filter(Boolean).join(", ")}
                  </option>
                ))}
                <option value="new">Enter a different address</option>
              </select>
            </label>
          ) : <input type="hidden" name="address_id" value="new" />}
          {address ? (
            <p className="break-words text-sm text-slate-700 sm:hidden">
              {[address.address_line_1, address.address_line_2, address.city, address.postal_code, address.country_code].filter(Boolean).join(", ")}
            </p>
          ) : null}
          {!address ? <QuickShippingFields name={details.name} phone={details.phone} /> : null}
          <input type="hidden" name="billing_email" value={billingEmail} />
          {address && needsPhone ? (
            <label className="block text-sm font-semibold">Contact phone<input className={fieldClass} name="billing_phone" type="tel" autoComplete="tel" required maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          ) : <input type="hidden" name="billing_phone" value={phone} />}
        </fieldset>
      ) : <p className="text-sm text-slate-700">Sign in to use your delivery details.</p>}
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {state.error}
          {state.error.includes("saved checkout") ? <> <a href="/cart" className="underline">View saved checkouts</a></> : null}
        </p>
      ) : null}
      <p className="text-sm text-slate-700">Pay within 30 minutes. The stock hold ends if you cancel on EPS or the time runs out.</p>
      {express ? (
        <button type="submit" disabled={pending} className="sen-button-glow min-h-12 w-full rounded-xl px-5 font-semibold disabled:opacity-60">
          {pending ? "Opening EPS…" : "Continue to EPS"}{details.testMode ? " · Sandbox" : ""}
        </button>
      ) : (
        <button
          type="submit"
          disabled={busy}
          aria-label="এখনই অর্ডার করুন"
          className="flex w-full cursor-pointer flex-col items-center rounded-xl px-2 py-1 transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-wait disabled:opacity-60"
        >
          <Image
            src="/payments/order-now-bn.webp"
            alt=""
            width={1500}
            height={762}
            unoptimized
            className="h-auto w-full max-w-56"
          />
        </button>
      )}
      {!express && busy ? <EpsCheckoutProgress checkoutUrl={checkoutUrl} /> : null}
    </form>
  );
}
