"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { money } from "@/lib/orders/types";
import { catalogueItemKey, maximumCatalogueQuotationLines, maximumCatalogueQuotationQuantity, type QuotationCatalogueItem } from "@/lib/quotations/customer-catalogue-types";

type Line = QuotationCatalogueItem & { quantity: string };
const validQuantity = (quantity: string) => /^[0-9]+$/.test(quantity)
  && Number(quantity) >= 1 && Number(quantity) <= maximumCatalogueQuotationQuantity;

export function CustomerQuotationBuilder({ save }: {
  save: (state: { error?: string }, form: FormData) => Promise<{ error?: string }>;
}) {
  const [state, submit, pending] = useActionState(save, {});
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ term: string; items: QuotationCatalogueItem[]; failed?: boolean } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const search = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const matching = result?.term === term ? result : null;
  const currency = lines[0]?.currency ?? "BDT";
  const chosenKeys = new Set(lines.map(catalogueItemKey));
  const total = lines.reduce((sum, line) => sum + Math.round(line.unitPrice * (validQuantity(line.quantity) ? Number(line.quantity) : 0) * 100), 0) / 100;
  const submission = lines.map((line) => ({
    product_id: line.productId, variation_id: line.variationId,
    quantity: Number(line.quantity), expected_price: line.unitPrice, currency: line.currency,
  }));

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/account/quotation-products?" + new URLSearchParams({ q: term }), { signal: controller.signal });
        if (!response.ok) throw new Error("Quotation catalogue unavailable");
        const body = await response.json() as { items: QuotationCatalogueItem[] };
        if (!controller.signal.aborted) setResult({ term, items: body.items });
      } catch {
        if (!controller.signal.aborted) setResult({ term, items: [], failed: true });
      }
    }, term ? 140 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, term]);

  function add(item: QuotationCatalogueItem) {
    if (chosenKeys.has(catalogueItemKey(item)) || lines.length >= maximumCatalogueQuotationLines || lines.length && item.currency !== currency) return;
    setLines((current) => [...current, { ...item, quantity: "1" }]);
    search.current?.focus();
    setQuery("");
    setResult(null);
    setOpen(false);
  }

  return (
    <form action={submit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="min-w-0 space-y-4 rounded-2xl border bg-[var(--surface)] p-4 sm:p-5" aria-label="Quotation items">
        <label className="block text-sm font-semibold">
          Reference name
          <input name="subject" maxLength={200} placeholder="Catalogue quotation"
            className="mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-base" />
        </label>
        <div>
          <label htmlFor="quotation-catalogue-search" className="block text-sm font-semibold">Find a product</label>
          <input ref={search} id="quotation-catalogue-search" value={query} placeholder="Search products, SKU or model" autoComplete="off"
            aria-controls={open ? "quotation-catalogue-results" : undefined}
            onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
            onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false);
              if (event.key === "Enter") { event.preventDefault(); setOpen(true); }
            }}
            className="mt-1 block w-full rounded-lg border bg-white px-3 py-2.5 text-base" />
          {open ? (
            <div id="quotation-catalogue-results" className="mt-2 max-h-72 overflow-y-auto overscroll-contain rounded-lg border bg-white">
              {matching?.items.length ? (
                <ul>
                  {matching.items.map((item) => {
                    const added = chosenKeys.has(catalogueItemKey(item));
                    const otherCurrency = lines.length > 0 && item.currency !== currency;
                    return (
                      <li key={catalogueItemKey(item)} className="border-b last:border-0">
                        <button type="button" onClick={() => add(item)} disabled={pending || added || otherCurrency || lines.length >= maximumCatalogueQuotationLines}
                          className="flex w-full items-center justify-between gap-4 px-3 py-2.5 text-left hover:bg-blue-50 focus-visible:bg-blue-50 disabled:opacity-55">
                          <span className="min-w-0 break-words"><strong className="block text-sm">{item.name}</strong><span className="text-xs text-slate-600">{item.sku}</span></span>
                          <span className="shrink-0 text-right text-sm font-semibold">{money(item.unitPrice, item.currency)}
                            {added || otherCurrency ? <span className="block text-xs text-slate-600">{added ? "Added" : "Different currency"}</span> : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p role="status" className="p-3 text-sm text-slate-600">{!matching ? "Finding products…" : matching.failed ? "Unable to load products. Try another search." : "No priced products match."}</p>}
            </div>
          ) : null}
        </div>
        {lines.length ? (
          <ul className="divide-y rounded-lg border">
            {lines.map((line) => {
              const key = catalogueItemKey(line);
              return (
                <li key={key} className="grid items-center gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_7rem_8rem_auto]">
                  <div><strong className="block text-sm">{line.name}</strong><span className="text-xs text-slate-600">{line.sku} · {money(line.unitPrice, line.currency)} each</span></div>
                  <label className="text-sm font-semibold">Quantity
                    <input type="number" min={1} max={maximumCatalogueQuotationQuantity} step={1} required disabled={pending}
                      aria-label={"Quantity for " + line.name} value={line.quantity}
                      onChange={(event) => {
                        const quantity = event.target.value;
                        setLines((current) => current.map((entry) => catalogueItemKey(entry) === key ? { ...entry, quantity } : entry));
                      }}
                      className="mt-1 block w-full rounded-lg border bg-white px-3 py-2" />
                  </label>
                  <span className="font-semibold">{money(validQuantity(line.quantity) ? line.unitPrice * Number(line.quantity) : 0, line.currency)}</span>
                  <button type="button" disabled={pending} onClick={() => setLines((current) => current.filter((entry) => catalogueItemKey(entry) !== key))}
                    aria-label={"Remove " + line.name} className="justify-self-start rounded-lg border px-3 py-2 text-sm font-semibold text-red-800">Remove</button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
      <aside className="space-y-3 rounded-2xl border bg-[var(--surface)] p-4 sm:p-5">
        <h2 className="text-lg font-bold">Quotation total</h2>
        <p className="text-2xl font-bold" aria-live="polite">{money(total, currency)}</p>
        <p className="text-sm text-[var(--muted-text)]">Based on catalogue prices for the selected quantities.</p>
        <input type="hidden" name="lines" value={JSON.stringify(submission)} />
        {state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state.error}</p> : null}
        <button type="submit" disabled={!lines.length || lines.some((line) => !validQuantity(line.quantity)) || pending}
          className="w-full rounded-lg bg-[var(--primary)] px-4 py-2.5 font-bold text-[var(--primary-foreground)] disabled:opacity-50">
          {pending ? "Saving…" : "Save quotation"}
        </button>
      </aside>
    </form>
  );
}
