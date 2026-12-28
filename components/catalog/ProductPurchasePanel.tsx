"use client";

import { OrderNowButton } from "@/components/orders/OrderNowButton";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { publicStockLabel } from "@/lib/catalog/product-display";
import { epsProductTotal, type EpsProductSelection } from "@/lib/orders/eps-product-checkout";
import { EpsProductOrderForm, epsProductFormId, type EpsProductOrderAction, type EpsProductOrderDetails } from "./EpsProductOrderForm";

type Variation = {
  id: string;
  sku: string;
  combination_key: string;
  regular_price: number | null;
  sale_price: number | null;
  stock_status: string;
  available: number;
  incoming: number;
};

type PurchaseAction = (formData: FormData) => void | Promise<void>;

function money(amount: number | null, currency: string) {
  return amount === null
    ? "Price on request"
    : new Intl.NumberFormat("en", {
        style: "currency",
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(amount);
}

export function ProductPurchasePanel({
  attara = false,
  attaraCheckout,
  productName,
  productSlug,
  productType,
  currency,
  price,
  available,
  incoming,
  allowBackorders,
  variations,
  initialSelection,
  eps,
  epsAction,
  addAction,
  orderAction,
  conversationAction,
}: {
  attara?: boolean;
  attaraCheckout?: string;
  productName: string;
  productSlug: string;
  productType: string;
  currency: string;
  price: number | null;
  available: number;
  incoming: number;
  allowBackorders: boolean;
  variations: Variation[];
  initialSelection: EpsProductSelection | null;
  eps: EpsProductOrderDetails | null;
  epsAction: EpsProductOrderAction;
  addAction: PurchaseAction;
  orderAction: PurchaseAction;
  conversationAction: PurchaseAction;
}) {
  const [variationId, setVariationId] = useState(
    variations.find((variation) => variation.id === initialSelection?.variationId)?.id ?? variations[0]?.id ?? "",
  );
  const [quantity, setQuantity] = useState(initialSelection?.quantity ?? 1);
  const selected = useMemo(
    () => variations.find((variation) => variation.id === variationId) ?? null,
    [variationId, variations],
  );
  const selectedAvailable = selected ? Number(selected.available) : available;
  const selectedIncoming = selected ? Number(selected.incoming) : incoming;
  useEffect(() => {
    if (productType !== "variable" || !variationId) return;
    window.dispatchEvent(new CustomEvent("product-variation-change", { detail: { variationId } }));
  }, [productType, variationId]);
  const router=useRouter();
  useEffect(()=>{
    if(!attara)return;
    let disposed=false;
    const check=async()=>{
      if(document.hidden)return;
      try {
        const result=await fetch('/api/al-attara?inventory='+encodeURIComponent(productSlug),{cache:'no-store'});
        if(!result.ok)return;
        const current=await result.json();
        if(!disposed && (current.available!==available || current.price!==price))router.refresh();
      } catch { /* Keep the last confirmed balance until the next check. */ }
    };
    const interval=setInterval(check,15000);
    window.addEventListener('focus',check);
    return ()=>{disposed=true;clearInterval(interval);window.removeEventListener('focus',check)};
  },[attara,available,price,productSlug,router]);
  const canOrder = Boolean(
    (productType === "variable" ? selected : true) &&
      (attara ? selectedAvailable>=1 && Number(selected ? selected.sale_price ?? selected.regular_price : price)>0 : selectedAvailable > 0 || allowBackorders),
  );
  const stocked = Math.max(1, Math.floor(selectedAvailable));
  const maxQuantity = attara ? Math.min(99, stocked) : allowBackorders ? 99 : stocked;
  const total = canOrder && quantity <= selectedAvailable
    ? epsProductTotal(selected ? selected.sale_price ?? selected.regular_price : price, quantity)
    : null;
  const reviewedTotal = eps && !attara ? total : null;

  return (
    <div id="purchase" className="mt-7 scroll-mt-52">
      {productType === "variable" ? (
        <label className="block text-sm font-semibold text-slate-800">
          Select configuration
          <select
            name={reviewedTotal ? "variation_id" : "variation_selector"}
            form={reviewedTotal ? epsProductFormId : undefined}
            value={variationId}
            onChange={(event) => {
              const nextVariationId = event.target.value;
              setVariationId(nextVariationId);
              window.dispatchEvent(new CustomEvent("product-variation-change", { detail: { variationId: nextVariationId } }));
              setQuantity(1);
            }}
            className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-950"
          >
            {variations.map((variation) => {
              const price = variation.sale_price ?? variation.regular_price;
              const availability = `${publicStockLabel(variation.available)}${
                variation.incoming > 0
                  ? ` · Incoming: ${variation.incoming}`
                  : ""
              }`;
              return (
                <option key={variation.id} value={variation.id}>
                  {variation.combination_key} — {money(price, currency)} — {availability}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}

      {selected ? (
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-blue-50 px-3 py-1.5 font-semibold text-blue-800">
            SKU: {selected.sku}
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">
            {money(selected.sale_price ?? selected.regular_price, currency)}
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">
            {publicStockLabel(selected.available)}
          </span>
        </div>
      ) : null}

      {canOrder ? (
        <div className={reviewedTotal ? "mt-5 grid gap-3 sm:grid-cols-[7rem_1fr]" : "mt-5 grid gap-3 sm:grid-cols-[7rem_1fr_1fr]"}>
          <label className="text-sm font-semibold">
            Quantity
            <input
              form={reviewedTotal ? epsProductFormId : undefined}
              name="quantity"
              value={quantity}
              onChange={(event) =>
                setQuantity(Math.min(maxQuantity, Math.max(1, Math.floor(Number(event.target.value)) || 1)))
              }
              type="number"
              min="1"
              max={maxQuantity}
              className={`mt-1 w-full rounded-xl border p-3 text-slate-950 ${attara ? "bg-white" : ""}`}
            />
          </label>
          <form action={addAction} className="self-end">
            <input name="quantity" type="hidden" value={quantity} />
            {selected ? <input name="variation_id" type="hidden" value={selected.id} /> : null}
            <button className="min-h-12 w-full rounded-xl border-2 border-cyan-700 bg-white px-5 font-semibold text-cyan-900 transition hover:-translate-y-0.5 hover:bg-cyan-50">
              Add to cart
            </button>
          </form>
          {attara ? <form action={attaraCheckout} method="post" className="self-end">
            <input type="hidden" name="slug" value={productSlug} />
            {selected ? <input type="hidden" name="variation_id" value={selected.id} /> : null}
            <input type="hidden" name="expected_total" value={total ?? ""} />
            <input type="hidden" name="quantity" value={quantity} />
            <OrderNowButton attara disabled={!attaraCheckout || !total} />
          </form> : !reviewedTotal ? <form action={orderAction} className="self-end">
            <input name="quantity" type="hidden" value={quantity} />
            {selected ? <input name="variation_id" type="hidden" value={selected.id} /> : null}
            <OrderNowButton />
          </form> : null}
        </div>
      ) : attara ? (
        <div className="mt-5"><OrderNowButton attara disabled /></div>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <a
            href={`/request-quote?product=${encodeURIComponent(productSlug)}`}
            className="sen-button-glow inline-flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold"
          >
            Request quotation
          </a>
          <form action={conversationAction}>
            <input
              type="hidden"
              name="message"
              value={`I would like to discuss availability and sourcing for ${productName}${selected ? ` (${selected.combination_key})` : ""}.`}
            />
            <button className="h-full min-h-12 w-full rounded-xl border border-slate-300 bg-white px-5 font-semibold text-[#10152f]">
              Talk to SEN
            </button>
          </form>
        </div>
      )}

      {eps && reviewedTotal ? (
        <EpsProductOrderForm attara={attara} details={eps} selection={{ quantity, variationId: selected?.id ?? null }} total={reviewedTotal} action={epsAction} />
      ) : null}

      {productType === "variable" && !variations.length ? (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          Configurations are being prepared. Please request a quotation.
        </p>
      ) : null}
      {!canOrder && selectedIncoming > 0 ? (
        <p className="mt-3 text-sm text-slate-600">{selectedIncoming} unit(s) are incoming.</p>
      ) : null}
    </div>
  );
}
