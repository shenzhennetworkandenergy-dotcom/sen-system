"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CartOption } from "@/lib/whatsapp/cart-link";
import type { WhatsappContact } from "@/lib/whatsapp/directory";
import { whatsappRequest } from "./whatsapp-request";
import styles from "./company-whatsapp.module.css";

type Row = CartOption & { quantity: number };
type Saved = { id: string; url: string };
const money = new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT" });
const keyOf = (p: CartOption) => p.variation_id ?? p.product_id;
const labelOf = (p: CartOption) => [p.name, p.configuration].filter(Boolean).join(" · ");

export function WhatsappOrderLink({ contact, canSend, onLink, onClose }: {
  contact: WhatsappContact;
  canSend: boolean;
  onLink?: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const heading = useId();
  const [customer, setCustomer] = useState<{ name: string; email: string }>();
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<{ query: string; products?: CartOption[]; error?: string }>();
  const [lines, setLines] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved>();
  const [accepted, setAccepted] = useState(false);
  const [copied, setCopied] = useState(false);
  const customerId = contact.customer_profile_id;
  const to = contact.recipient;
  const query = search.trim();
  const total = lines.reduce((sum, p) => sum + Math.round(p.price * 100) * p.quantity, 0) / 100;
  const valid = customer && lines.length > 0 && lines.every(p => Number.isInteger(p.quantity) && p.quantity >= 1 && p.quantity <= p.available);

  useEffect(() => {
    dialog.current?.showModal();
    if (!customerId) return;
    const controller = new AbortController();
    whatsappRequest<{ name: string; email: string }>("order-links", { mode: "customer", to, customerId }, controller.signal)
      .then(value => { if (!controller.signal.aborted) setCustomer(value); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [customerId, to]);

  useEffect(() => { if (customer) input.current?.focus(); }, [customer]);

  useEffect(() => {
    if (!query || !customerId || saved) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { products } = await whatsappRequest<{ products: CartOption[] }>("order-links",
          { mode: "search", to, customerId, query }, controller.signal);
        if (!controller.signal.aborted) setResults({ query, products });
      } catch (failure) {
        if (!controller.signal.aborted) setResults({ query, error: (failure as Error).message });
      }
    }, 200);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query, to, customerId, saved]);

  async function save(send: boolean) {
    if (!valid || busy || saved) return;
    setBusy(true);
    setError("");
    try {
      const selection = lines.map(({ product_id, variation_id, quantity, price, existing }) =>
        ({ product_id, variation_id, quantity, price, existing }));
      const payload = JSON.stringify(selection);
      if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
      const link = await whatsappRequest<Saved>("order-links",
        { mode: "save", to, customerId, requestId: request.current.id, lines: selection });
      setSaved(link);
      if (send) {
        const sent = await whatsappRequest<{ accepted: boolean }>("order-links", { mode: "send", to, customerId, id: link.id });
        setAccepted(sent.accepted);
      }
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className={styles.dialog + " " + styles.orderDialog} aria-labelledby={heading}
    onCancel={event => { event.stopPropagation(); if (busy) event.preventDefault(); }}
    onClose={event => { event.stopPropagation(); onClose(); }}>
    <div className={styles.heading}>
      <div className="min-w-0 wrap-anywhere"><h2 id={heading}>Create Order Link</h2>
        <p>{[contact.company_name, contact.display_name, "+" + to].filter(Boolean).join(" · ")}</p>
      </div>
      <button type="button" aria-label="Close order link" className={styles.close} disabled={busy} onClick={() => dialog.current?.close()}>×</button>
    </div>
    {!customerId ? <div className={styles.form}>
      <p>Link this WhatsApp number to one existing SEN customer before preparing their cart.</p>
      {onLink ? <div className={styles.actions}><button className={styles.primary} type="button" onClick={onLink}>Find and link customer</button></div>
        : <p>Ask an administrator to link the account.</p>}
    </div> : !customer ? <div className={styles.form}>
      {error ? <p className={styles.error} role="alert">{error}</p> : <p role="status">Checking customer account…</p>}
    </div> : <>
      <div className={styles.form}>
        <div className={styles.connection}><strong>Customer cart</strong> · {[customer.name, customer.email].filter(Boolean).join(" · ")}</div>
        {!saved && <div className={styles.fields}>
          <label>Find a product
            <input ref={input} value={search} placeholder="Product name, SKU or model" type="search" maxLength={80}
              autoComplete="off" disabled={busy} onChange={event => setSearch(event.target.value)} />
          </label>
          {query && <div className="grid gap-1 max-h-60 overflow-y-auto" aria-label="Order product results">
            {results?.query !== query ? <p className={styles.note}>Searching…</p>
              : results.error ? <p role="alert" className={styles.error}>{results.error}</p>
              : !results.products?.length ? <p className={styles.note}>No matching products.</p>
              : results.products.map(p => {
                const added = lines.some(row => keyOf(row) === keyOf(p));
                return <button key={keyOf(p)} type="button" className={styles.orderResult}
                  disabled={busy || !p.available || added || lines.length >= 25}
                  onClick={() => {
                    setLines([...lines, { ...p, quantity: Math.min(p.existing || 1, p.available) }]);
                    setError(""); setSearch(""); setResults(undefined); input.current?.focus();
                  }}>
                  <span className="min-w-0 wrap-anywhere"><strong>{labelOf(p)}</strong>
                    <span className={"block " + styles.note}>{p.sku} · {money.format(p.price)} · {p.available} available</span>
                  </span>
                  <b className="shrink-0">{added ? "Added" : !p.available ? "Out of stock" : "+ Add"}</b>
                </button>;
              })}
          </div>}
        </div>}
        {!lines.length && <p className={styles.connection}>Add the requested products, then check each quantity. Only these items will be selected for EPS payment.</p>}
        {lines.map(p => <div className={styles.orderRow} key={keyOf(p)}>
          <div className="min-w-0 wrap-anywhere">
            <strong>{labelOf(p)}</strong>
            <p className={styles.note}>{p.sku} · {money.format(p.price)} each</p>
            {!saved && <p className={styles.note}>{p.available} available{p.existing ? " · In cart " + p.existing : ""}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {saved ? <span>Qty {p.quantity}</span> : <label className="text-xs font-semibold">Qty
              <input type="number" aria-label={"Quantity for " + p.sku} value={p.quantity || ""}
                min={1} max={p.available} step={1} disabled={busy}
                onChange={event => {
                  const quantity = Number(event.target.value);
                  setLines(lines.map(row => row === p ? { ...row, quantity } : row)); setError("");
                }} />
            </label>}
            <b className="tabular-nums">{money.format(Math.round(p.price * 100) * p.quantity / 100)}</b>
            {!saved && <button type="button" disabled={busy} className="cursor-pointer text-red-700 underline dark:text-red-300"
              aria-label={"Remove " + p.sku} onClick={() => { setLines(lines.filter(row => row !== p)); setError(""); }}>Remove</button>}
          </div>
          {!saved && (p.quantity < 1 || !Number.isInteger(p.quantity) || p.quantity > p.available
            ? <p className={styles.error}>Choose a whole quantity from 1 to {p.available}.</p>
            : p.existing > 0 && p.existing !== p.quantity && <p className={styles.connection}>Saving replaces the existing quantity of {p.existing} with {p.quantity}.</p>)}
        </div>)}
        {lines.length === 25 && !saved && <p className={styles.note}>Maximum 25 products per order link.</p>}
      </div>
      <div className={styles.orderFooter}>
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
          <span>{lines.length} {lines.length === 1 ? "product" : "products"} · Order total</span>
          <span className="text-xl tabular-nums" aria-live="polite">{money.format(total)}</span>
        </div>
        {saved ? <>
          <p className={styles.success} role="status">Saved to customer cart. {busy ? "Submitting to WhatsApp…" : accepted ? "Accepted by WhatsApp." : "Link ready to copy."}</p>
          <div className={styles.fields}><label>Order link · Valid for 24 hours
            <input readOnly value={saved.url} onFocus={event => event.target.select()} />
          </label></div>
          <div className={styles.actions}><button type="button" className={styles.primary}
            onClick={async () => {
              try { await navigator.clipboard.writeText(saved.url); setCopied(true); }
              catch { setError("Select the link above and copy it manually."); }
            }}>{copied ? "Link copied" : "Copy order link"}</button></div>
        </> : <>
          <p className={styles.note}>The link lasts 24 hours. Other cart items stay separate. Stock is checked again at checkout.</p>
          {!canSend && <p className={styles.note}>WhatsApp replies are unavailable. Save and copy the link to share it manually.</p>}
          <div className={styles.actions}>
            <button type="button" className={canSend ? styles.secondary : styles.primary} disabled={!valid || busy}
              onClick={() => save(false)}>Save to cart &amp; get link</button>
            {canSend && <button type="button" className={styles.primary} disabled={!valid || busy}
              onClick={() => save(true)}>{busy ? "Saving…" : "Save to cart & send link"}</button>}
          </div>
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
    </>}
  </dialog>;
}
